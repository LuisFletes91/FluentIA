import type { ServerEnv } from "@/lib/env";
import { ProviderError, type Providers } from "@/lib/providers/types";

/**
 * Live providers are deliberately inert in M0. Integration with OpenAI Realtime
 * / Responses and Azure Speech happens in M1/M3, after checking the current
 * official docs and model IDs. Even then, every call requires
 * FLUENTAI_ALLOW_PAID_CALLS=true (explicit user consent to paid usage).
 */
function guard(env: ServerEnv, capability: string, requiredKeys: (keyof ServerEnv)[]): never {
  if (!env.FLUENTAI_ALLOW_PAID_CALLS) {
    throw new ProviderError("paid_calls_not_authorized", `${capability}: paid calls are disabled (FLUENTAI_ALLOW_PAID_CALLS=false).`);
  }
  const missing = requiredKeys.filter((key) => !env[key]);
  if (missing.length > 0) {
    throw new ProviderError("provider_not_configured", `${capability}: missing ${missing.join(", ")}.`);
  }
  throw new ProviderError("not_implemented", `${capability}: live integration is scheduled for a later milestone.`);
}

export function createLiveProviders(env: ServerEnv): Providers {
  return {
    realtime: {
      source: "live",
      async createClientSecret() {
        return guard(env, "Realtime", ["OPENAI_API_KEY", "OPENAI_REALTIME_MODEL"]);
      },
    },
    analysis: {
      source: "live",
      async analyzeTranscript() {
        return guard(env, "Analysis", ["OPENAI_API_KEY", "OPENAI_ANALYSIS_MODEL"]);
      },
    },
    pronunciation: {
      source: "live",
      async assess() {
        return guard(env, "Pronunciation", ["AZURE_SPEECH_KEY", "AZURE_SPEECH_REGION"]);
      },
    },
    speech: {
      source: "live",
      async synthesize() {
        return guard(env, "Speech synthesis", ["OPENAI_API_KEY"]);
      },
    },
  };
}
