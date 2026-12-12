import { describe, expect, it } from "vitest";
import { parseServerEnv } from "@/lib/env";
import { selectProviders } from "@/lib/providers";
import { MOCK_LABEL, MOCK_REPORT, MOCK_TRANSCRIPT } from "@/lib/providers/mock/fixtures";
import { ProviderError } from "@/lib/providers/types";

const liveBase = {
  FLUENTAI_MODE: "live",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
  FLUENTAI_ALLOWED_EMAILS: "me@example.com",
};

describe("mock providers", () => {
  const providers = selectProviders(parseServerEnv({}));

  it("labels every result as mock", async () => {
    const secret = await providers.realtime.createClientSecret({ sessionId: "s1", instructions: "x" });
    expect(secret.source).toBe("mock");
    expect(secret.value.startsWith("mock_")).toBe(true);
    const analysis = await providers.analysis.analyzeTranscript({ sessionId: "s1", turns: MOCK_TRANSCRIPT });
    expect(analysis.source).toBe("mock");
    expect(analysis.report.summaryEs.startsWith("[MOCK]")).toBe(true);
    expect(MOCK_LABEL).toMatch(/MOCK/);
  });

  it("never fabricates pronunciation or audio", async () => {
    const pron = await providers.pronunciation.assess({ referenceText: "Hello", locale: "en-US", audio: new Blob() });
    expect(pron.status).toBe("not_evaluated");
    const tts = await providers.speech.synthesize({ text: "Hello", voice: "en-US", speechRate: 1 });
    expect(tts.status).toBe("unavailable");
    expect(MOCK_REPORT.pronunciation.status).toBe("not_assessed");
  });

  it("only cites originals that appear in the referenced user turn", () => {
    for (const correction of MOCK_REPORT.corrections) {
      const turn = MOCK_TRANSCRIPT.find((t) => t.id === correction.turnId);
      expect(turn?.role).toBe("user");
      expect(turn?.text).toContain(correction.original);
    }
  });
});

describe("live providers in M0", () => {
  it("refuse calls unless paid calls are explicitly authorized", async () => {
    const providers = selectProviders(parseServerEnv({ ...liveBase, OPENAI_API_KEY: "sk-test" }));
    await expect(providers.realtime.createClientSecret({ sessionId: "s", instructions: "" })).rejects.toMatchObject({
      code: "paid_calls_not_authorized",
    });
    await expect(providers.analysis.analyzeTranscript({ sessionId: "s", turns: [] })).rejects.toBeInstanceOf(ProviderError);
  });

  it("report missing configuration before anything else when paid calls are allowed", async () => {
    const providers = selectProviders(parseServerEnv({ ...liveBase, FLUENTAI_ALLOW_PAID_CALLS: "true" }));
    await expect(providers.pronunciation.assess({ referenceText: "x", locale: "en-US", audio: new Blob() })).rejects.toMatchObject({
      code: "provider_not_configured",
    });
  });

  it("are not implemented yet even when fully configured (no network call possible)", async () => {
    const providers = selectProviders(
      parseServerEnv({ ...liveBase, FLUENTAI_ALLOW_PAID_CALLS: "true", OPENAI_API_KEY: "sk-test", OPENAI_REALTIME_MODEL: "configured-model" }),
    );
    await expect(providers.realtime.createClientSecret({ sessionId: "s", instructions: "" })).rejects.toMatchObject({
      code: "not_implemented",
    });
  });
});
