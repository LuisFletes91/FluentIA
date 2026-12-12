import { createHash } from "node:crypto";
import { z } from "zod";
import { ANALYSIS_PROMPT_VERSION, ANALYSIS_SYSTEM_PROMPT, buildAnalysisTranscript } from "@/lib/ai/prompts";
import { REPORT_JSON_SCHEMA } from "@/lib/ai/report-json-schema";
import { reportSchema, REPORT_SCHEMA_VERSION } from "@/lib/contracts/report";
import type { ServerEnv } from "@/lib/env";
import { ProviderError, type AnalysisProvider, type Providers, type RealtimeProvider } from "@/lib/providers/types";

/**
 * Live providers. Every call requires FLUENTAI_ALLOW_PAID_CALLS=true (explicit
 * user consent to paid usage) plus the provider keys/model IDs. They use plain
 * fetch (no SDK) against the OpenAI GA endpoints:
 *  - POST /v1/realtime/client_secrets (ephemeral key for the browser WebRTC call)
 *  - POST /v1/responses (structured report, json_schema strict)
 * Azure Speech (pronunciation) and TTS arrive in M3.
 */
export const OPENAI_BASE_URL = "https://api.openai.com/v1";
export const CLIENT_SECRET_TTL_SECONDS = 60;
const SECRET_TIMEOUT_MS = 15_000;

/** Throws unless paid calls are authorized and every required setting is present. */
function assertReady(env: ServerEnv, capability: string, requiredKeys: (keyof ServerEnv)[]): void {
  if (!env.FLUENTAI_ALLOW_PAID_CALLS) {
    throw new ProviderError("paid_calls_not_authorized", `${capability}: paid calls are disabled (FLUENTAI_ALLOW_PAID_CALLS=false).`);
  }
  const missing = requiredKeys.filter((key) => !env[key]);
  if (missing.length > 0) {
    throw new ProviderError("provider_not_configured", `${capability}: missing ${missing.join(", ")}.`);
  }
}

function notImplemented(capability: string): never {
  throw new ProviderError("not_implemented", `${capability}: live integration is scheduled for a later milestone.`);
}

/** Stable, non-reversible identifier so OpenAI can attribute abuse without receiving the user id. */
export function hashSafetyIdentifier(userId: string): string {
  return createHash("sha256").update(userId).digest("hex");
}

const clientSecretResponse = z.object({ value: z.string().min(1), expires_at: z.number() });

const responsesOutput = z.object({
  output_text: z.string().optional(),
  output: z
    .array(
      z.object({
        type: z.string(),
        content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
      }),
    )
    .optional(),
});

function extractOutputText(body: z.infer<typeof responsesOutput>): string {
  for (const item of body.output ?? []) {
    for (const part of item.content ?? []) {
      if (part.type === "refusal") throw new ProviderError("invalid_output", "Analysis: the model refused to produce a report.");
    }
  }
  if (typeof body.output_text === "string" && body.output_text.length > 0) return body.output_text;
  const texts = (body.output ?? [])
    .filter((item) => item.type === "message")
    .flatMap((item) => item.content ?? [])
    .filter((part) => part.type === "output_text" && typeof part.text === "string")
    .map((part) => part.text as string);
  if (texts.length === 0) throw new ProviderError("invalid_output", "Analysis: the response contained no output text.");
  return texts.join("");
}

function createRealtime(env: ServerEnv): RealtimeProvider {
  return {
    source: "live",
    async createClientSecret({ instructions, userId }) {
      assertReady(env, "Realtime", ["OPENAI_API_KEY", "OPENAI_REALTIME_MODEL", "OPENAI_TRANSCRIPTION_MODEL"]);
      const model = env.OPENAI_REALTIME_MODEL!;
      const headers: Record<string, string> = {
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      };
      if (userId) headers["OpenAI-Safety-Identifier"] = hashSafetyIdentifier(userId);

      const body = {
        expires_after: { anchor: "created_at", seconds: CLIENT_SECRET_TTL_SECONDS },
        session: {
          type: "realtime",
          model,
          instructions,
          audio: {
            input: {
              transcription: { model: env.OPENAI_TRANSCRIPTION_MODEL, language: "en" },
              turn_detection: { type: "semantic_vad" },
            },
            output: { voice: env.OPENAI_REALTIME_VOICE },
          },
        },
      };

      let response: Response;
      try {
        response = await fetch(`${OPENAI_BASE_URL}/realtime/client_secrets`, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(SECRET_TIMEOUT_MS),
        });
      } catch {
        throw new ProviderError("upstream_error", "Realtime: could not reach the provider.");
      }
      if (!response.ok) throw new ProviderError("upstream_error", `Realtime: provider returned HTTP ${response.status}.`);
      const parsed = clientSecretResponse.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new ProviderError("invalid_output", "Realtime: unexpected provider response.");
      return {
        source: "live",
        value: parsed.data.value,
        expiresAt: new Date(parsed.data.expires_at * 1000).toISOString(),
        model,
      };
    },
  };
}

function createAnalysis(env: ServerEnv): AnalysisProvider {
  return {
    source: "live",
    async analyzeTranscript({ turns, signal }) {
      assertReady(env, "Analysis", ["OPENAI_API_KEY", "OPENAI_ANALYSIS_MODEL"]);
      const model = env.OPENAI_ANALYSIS_MODEL!;
      const body = {
        model,
        store: false,
        input: [
          { role: "system", content: ANALYSIS_SYSTEM_PROMPT },
          { role: "user", content: buildAnalysisTranscript(turns) },
        ],
        text: { format: { type: "json_schema", name: "fluentai_report", strict: true, schema: REPORT_JSON_SCHEMA } },
      };

      let response: Response;
      try {
        response = await fetch(`${OPENAI_BASE_URL}/responses`, {
          method: "POST",
          headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: signal ?? AbortSignal.timeout(env.FLUENTAI_ANALYSIS_TIMEOUT_MS),
        });
      } catch (error) {
        if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) {
          throw new ProviderError("timeout", "Analysis: the provider did not answer in time.");
        }
        throw new ProviderError("upstream_error", "Analysis: could not reach the provider.");
      }
      if (!response.ok) throw new ProviderError("upstream_error", `Analysis: provider returned HTTP ${response.status}.`);

      const envelope = responsesOutput.safeParse(await response.json().catch(() => null));
      if (!envelope.success) throw new ProviderError("invalid_output", "Analysis: unexpected provider response.");
      const text = extractOutputText(envelope.data);

      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new ProviderError("invalid_output", "Analysis: the model did not return valid JSON.");
      }
      if (typeof json !== "object" || json === null || Array.isArray(json)) {
        throw new ProviderError("invalid_output", "Analysis: the model did not return a JSON object.");
      }
      // The server, not the model, sets schemaVersion and pronunciation.
      const parsed = reportSchema.safeParse({
        ...json,
        schemaVersion: REPORT_SCHEMA_VERSION,
        pronunciation: { status: "not_assessed", assessmentIds: [] },
      });
      if (!parsed.success) throw new ProviderError("invalid_output", "Analysis: the report did not match the expected schema.");
      return { source: "live", report: parsed.data, promptVersion: ANALYSIS_PROMPT_VERSION, model };
    },
  };
}

export function createLiveProviders(env: ServerEnv): Providers {
  return {
    realtime: createRealtime(env),
    analysis: createAnalysis(env),
    pronunciation: {
      source: "live",
      async assess() {
        assertReady(env, "Pronunciation", ["AZURE_SPEECH_KEY", "AZURE_SPEECH_REGION"]);
        return notImplemented("Pronunciation");
      },
    },
    speech: {
      source: "live",
      async synthesize() {
        assertReady(env, "Speech synthesis", ["OPENAI_API_KEY"]);
        return notImplemented("Speech synthesis");
      },
    },
  };
}
