import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/lib/auth/types";
import { createMemorySessionStore } from "@/lib/data/memory-session-store";
import { parseServerEnv } from "@/lib/env";
import { SCENARIOS } from "@/lib/learning/scenarios";
import { createMockProviders } from "@/lib/providers/mock";
import { ProviderError, type AnalysisProvider, type Providers } from "@/lib/providers/types";
import { selectProviders } from "@/lib/providers";
import { addTurn, analyzeSession, createSession, finishSession, getDetail, issueRealtime, type SessionDeps } from "@/lib/sessions/service";

const user: AuthUser = { id: "00000000-0000-4000-8000-0000000000c1", email: "a@example.test", mock: true };
const store = createMemorySessionStore();
const SCENARIO = SCENARIOS[0]!.id;
const reportFor = (turnId: string, original: string) => ({
  schemaVersion: 1 as const,
  summaryEs: "Resumen.",
  corrections: [
    { turnId, original, corrected: "x", category: "grammar" as const, patternKey: "p", explanationEs: "e", c1Alternative: null, confidence: "high" as const },
  ],
  strengths: [],
  chunks: [],
  exercises: [],
  pronunciation: { status: "not_assessed" as const, assessmentIds: [] },
});

function deps(analysis?: AnalysisProvider, envOverrides: Record<string, string> = {}): SessionDeps {
  const providers: Providers = { ...createMockProviders(), ...(analysis ? { analysis } : {}) };
  return { repo: store, providers, env: parseServerEnv(envOverrides) };
}

async function activeSession(d: SessionDeps) {
  const created = await createSession(d, user, { scenarioId: SCENARIO, mode: "conversation" });
  if (!created.ok) throw new Error("create failed");
  const issued = await issueRealtime(d, user, created.value.id);
  expect(issued.ok).toBe(true);
  for (const [i, [role, text]] of (
    [
      ["assistant", "What did you do?"],
      ["user", "I go to the beach with my family."],
    ] as const
  ).entries()) {
    expect((await addTurn(d, user, created.value.id, { eventId: `e${i}`, role, text })).ok).toBe(true);
  }
  return created.value.id;
}
const finish = (d: SessionDeps, id: string) => finishSession(d, user, id, { transcriptComplete: true, reason: "user" });

beforeEach(() => {
  store.reset();
  vi.useRealTimers();
});

describe("configurable limits", () => {
  it("uses env values for the daily session limit and the default duration", async () => {
    const d = deps(undefined, { FLUENTAI_MAX_DAILY_SESSIONS: "1", FLUENTAI_SESSION_DEFAULT_MINUTES: "12" });
    const first = await createSession(d, user, { scenarioId: SCENARIO, mode: "conversation" });
    expect(first.ok && first.value.durationLimitMinutes).toBe(12);
    const second = await createSession(d, user, { scenarioId: SCENARIO, mode: "conversation" });
    expect(second).toMatchObject({ ok: false, error: { code: "rate_limited", retryable: true } });
  });

  it("prefers the request, then the profile session length, then the env default", async () => {
    const d = deps();
    const a = await createSession(d, user, { scenarioId: SCENARIO, mode: "conversation", durationMinutes: 9 }, 25);
    const b = await createSession(d, user, { scenarioId: SCENARIO, mode: "conversation" }, 25);
    const c = await createSession(d, user, { scenarioId: SCENARIO, mode: "conversation" });
    expect([a, b, c].map((r) => r.ok && r.value.durationLimitMinutes)).toEqual([9, 25, 20]);
  });

  it("limits realtime secrets per hour using the configured value", async () => {
    const d = deps(undefined, { FLUENTAI_MAX_REALTIME_SECRETS_PER_HOUR: "2" });
    const created = await createSession(d, user, { scenarioId: SCENARIO, mode: "conversation" });
    const id = created.ok ? created.value.id : "";
    expect((await issueRealtime(d, user, id)).ok).toBe(true);
    expect((await issueRealtime(d, user, id)).ok).toBe(true);
    expect(await issueRealtime(d, user, id)).toMatchObject({ ok: false, error: { code: "rate_limited" } });
    // Issuances older than one hour no longer count.
    expect(await store.countSecretIssuancesSince(user, new Date(Date.now() + 61 * 60_000).toISOString())).toBe(0);
  });
});

describe("live realtime without consent", () => {
  it("surfaces paid_calls_not_authorized and does not count an issuance", async () => {
    const liveEnv = {
      FLUENTAI_MODE: "live",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
      FLUENTAI_ALLOWED_EMAILS: "a@example.test",
      OPENAI_API_KEY: "sk-test",
    };
    const env = parseServerEnv(liveEnv);
    const d: SessionDeps = { repo: store, providers: selectProviders(env), env };
    const created = await createSession(d, user, { scenarioId: SCENARIO, mode: "conversation" });
    const id = created.ok ? created.value.id : "";
    expect(await issueRealtime(d, user, id)).toMatchObject({ ok: false, error: { code: "paid_calls_not_authorized", retryable: false } });
    expect(await store.countSecretIssuancesSince(user, new Date(0).toISOString())).toBe(0);
    expect((await store.getSession(user, id))!.status).toBe("created");
  });
});

describe("analysis failures and retry", () => {
  it("moves to recoverable_error with a retryable error, then retries successfully", async () => {
    let calls = 0;
    const flaky: AnalysisProvider = {
      source: "mock",
      async analyzeTranscript({ turns }) {
        calls += 1;
        if (calls === 1) throw new ProviderError("upstream_error", "boom");
        const user = turns.find((t) => t.role === "user")!;
        return { source: "mock", report: reportFor(user.id, "I go to the beach"), promptVersion: "test-v1", model: "mock-test" };
      },
    };
    const d = deps(flaky);
    const id = await activeSession(d);

    const failed = await finish(d, id);
    expect(failed).toMatchObject({ ok: false, error: { code: "analysis_failed", retryable: true } });
    expect((await store.getSession(user, id))!.status).toBe("recoverable_error");
    expect(await store.getReport(user, id)).toBeNull();

    const retried = await analyzeSession(d, user, id);
    expect(retried).toMatchObject({ ok: true, value: { status: "completed" } });
    expect((await store.getSession(user, id))!.status).toBe("completed");

    // Idempotent afterwards: no new provider call, same report.
    const again = await analyzeSession(d, user, id);
    expect(calls).toBe(2);
    expect(again.ok && again.value.status === "completed" && again.value.report.promptVersion).toBe("test-v1");
  });

  it("treats invalid AI output as a retryable failure and never stores a report", async () => {
    const invalid: AnalysisProvider = {
      source: "live",
      async analyzeTranscript() {
        return { source: "live", report: { summaryEs: "" } as never, promptVersion: "x", model: "m" };
      },
    };
    const d = deps(invalid);
    const id = await activeSession(d);
    expect(await finish(d, id)).toMatchObject({ ok: false, error: { code: "analysis_failed", retryable: true } });
    expect(await store.getReport(user, id)).toBeNull();
  });

  it("bounds analysis with FLUENTAI_ANALYSIS_TIMEOUT_MS and aborts the provider", async () => {
    let aborted = false;
    const slow: AnalysisProvider = {
      source: "live",
      analyzeTranscript: ({ signal }) =>
        new Promise((_, reject) => {
          signal?.addEventListener("abort", () => {
            aborted = true;
            reject(new Error("aborted"));
          });
        }),
    };
    const d = deps(slow, { FLUENTAI_ANALYSIS_TIMEOUT_MS: "1000" });
    const id = await activeSession(d);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const pending = finish(d, id);
    await vi.advanceTimersByTimeAsync(1100);
    expect(await pending).toMatchObject({ ok: false, error: { code: "analysis_failed", retryable: true } });
    expect(aborted).toBe(true);
    expect((await store.getSession(user, id))!.status).toBe("recoverable_error");
  });

  it("drops unverifiable findings before persisting (original not in the turn, assistant turn)", async () => {
    const hallucinating: AnalysisProvider = {
      source: "live",
      async analyzeTranscript({ turns }) {
        const learner = turns.find((t) => t.role === "user")!;
        const tutor = turns.find((t) => t.role === "assistant")!;
        const report = reportFor(learner.id, "text the learner never said");
        report.corrections.push({ ...report.corrections[0]!, turnId: tutor.id, original: "What did you do" });
        report.corrections.push({ ...report.corrections[0]!, turnId: learner.id, original: "go to the beach" });
        return { source: "live", report, promptVersion: "p1", model: "m1" };
      },
    };
    const d = deps(hallucinating);
    const id = await activeSession(d);
    const done = await finish(d, id);
    expect(done.ok && done.value.status === "completed" && done.value.report.payload.corrections.map((c) => c.original)).toEqual(["go to the beach"]);
    expect((await store.getSession(user, id))!.modelVersion).toBe("m1");
  });

  it("does not send flagged turns to the provider", async () => {
    const seen: string[] = [];
    const spy: AnalysisProvider = {
      source: "mock",
      async analyzeTranscript({ turns }) {
        seen.push(...turns.map((t) => t.text));
        return createMockProviders().analysis.analyzeTranscript({ sessionId: "s", turns });
      },
    };
    const d = deps(spy);
    const id = await activeSession(d);
    await addTurn(d, user, id, { eventId: "e9", role: "user", text: "Garbled transcript text here" });
    const garbled = (await store.listTurns(user, id)).find((t) => t.text.startsWith("Garbled"))!;
    await store.flagTurn(user, id, garbled.id, true);
    await finish(d, id);
    expect(seen).not.toContain("Garbled transcript text here");
    expect(seen).toContain("I go to the beach with my family.");
  });

  it("reports analysis as in progress instead of duplicating work on a second finish", async () => {
    const d = deps();
    const id = await activeSession(d);
    await store.updateSession(user, id, { status: "analyzing" });
    expect(await finish(d, id)).toMatchObject({ ok: true, value: { status: "analyzing" } });
    expect(await getDetail(d, user, id)).toMatchObject({ ok: true, value: { report: null } });
  });
});
