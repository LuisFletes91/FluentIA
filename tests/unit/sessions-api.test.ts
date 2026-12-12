import { beforeEach, describe, expect, it, vi } from "vitest";
import { MOCK_SESSION_COOKIE, MOCK_SESSION_VALUE, MOCK_USER_ID } from "@/lib/auth/mock-session";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));

const sessionsRoute = await import("@/app/api/sessions/route");
const sessionRoute = await import("@/app/api/sessions/[id]/route");
const realtimeRoute = await import("@/app/api/sessions/[id]/realtime/route");
const turnsRoute = await import("@/app/api/sessions/[id]/turns/route");
const turnRoute = await import("@/app/api/sessions/[id]/turns/[turnId]/route");
const finishRoute = await import("@/app/api/sessions/[id]/finish/route");
const analyzeRoute = await import("@/app/api/sessions/[id]/analyze/route");
const { createMemorySessionStore } = await import("@/lib/data/memory-session-store");
const { SCENARIOS } = await import("@/lib/learning/scenarios");

const store = createMemorySessionStore();
const WEEKEND = SCENARIOS[0]!.id;
const OTHER_USER = { id: "00000000-0000-4000-8000-0000000000bb", email: "other@example.test", mock: true };

const post = (url: string, body?: unknown, raw?: string) =>
  new Request(`http://localhost${url}`, {
    method: "POST",
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    headers: { "content-type": "application/json" },
  });
const patch = (url: string, body: unknown) =>
  new Request(`http://localhost${url}`, { method: "PATCH", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
const ctx = <T extends Record<string, string>>(params: T) => ({ params: Promise.resolve(params) });

async function createSession(body: Record<string, unknown> = { scenarioId: WEEKEND, mode: "conversation" }) {
  return sessionsRoute.POST(post("/api/sessions", body));
}
async function startSession() {
  const created = await (await createSession()).json();
  const res = await realtimeRoute.POST(post(`/api/sessions/${created.id}/realtime`), ctx({ id: created.id }));
  expect(res.status).toBe(200);
  return created.id as string;
}
const sendTurn = (id: string, turn: Record<string, unknown>) => turnsRoute.POST(post(`/api/sessions/${id}/turns`, turn), ctx({ id }));

beforeEach(() => {
  jar.clear();
  jar.set(MOCK_SESSION_COOKIE, MOCK_SESSION_VALUE);
  store.reset();
  vi.useRealTimers();
});

describe("auth and ownership", () => {
  it("returns 401 for every session endpoint when signed out", async () => {
    jar.clear();
    const id = "6a1f0c2e-0001-4000-8000-0000000000a1";
    const results = await Promise.all([
      sessionsRoute.POST(post("/api/sessions", {})),
      sessionRoute.GET(new Request("http://localhost/x"), ctx({ id })),
      realtimeRoute.POST(post("/x"), ctx({ id })),
      turnsRoute.POST(post("/x", {}), ctx({ id })),
      turnRoute.PATCH(patch("/x", {}), ctx({ id, turnId: id })),
      finishRoute.POST(post("/x", {}), ctx({ id })),
      analyzeRoute.POST(post("/x"), ctx({ id })),
    ]);
    expect(results.map((r) => r.status)).toEqual([401, 401, 401, 401, 401, 401, 401]);
    expect(await results[0]!.json()).toMatchObject({ code: "unauthenticated", retryable: false });
  });

  it("answers 404 (not 403, no leak) for another user's session on every endpoint", async () => {
    const foreign = await store.createSession(OTHER_USER, { scenarioId: WEEKEND, durationLimitMinutes: 20 });
    const id = foreign.id;
    const turn = { eventId: "e1", role: "user", text: "Hello" };
    const responses = [
      await sessionRoute.GET(new Request("http://localhost/x"), ctx({ id })),
      await realtimeRoute.POST(post("/x"), ctx({ id })),
      await turnsRoute.POST(post("/x", turn), ctx({ id })),
      await finishRoute.POST(post("/x", { transcriptComplete: true, reason: "user" }), ctx({ id })),
      await analyzeRoute.POST(post("/x"), ctx({ id })),
    ];
    expect(responses.map((r) => r.status)).toEqual([404, 404, 404, 404, 404]);
    expect(await store.getSession(OTHER_USER, id)).toMatchObject({ status: "created" });
  });

  it("cannot flag a turn of another user's session", async () => {
    const foreign = await store.createSession(OTHER_USER, { scenarioId: WEEKEND, durationLimitMinutes: 20 });
    const { turn } = await store.addTurn(OTHER_USER, foreign.id, { eventId: "e1", role: "user", text: "Hello" });
    const res = await turnRoute.PATCH(patch("/x", { flaggedIncorrect: true }), ctx({ id: foreign.id, turnId: turn.id }));
    expect(res.status).toBe(404);
    expect((await store.listTurns(OTHER_USER, foreign.id))[0]!.flaggedIncorrect).toBe(false);
  });

  it("treats malformed ids as 404", async () => {
    const res = await sessionRoute.GET(new Request("http://localhost/x"), ctx({ id: "not-a-uuid" }));
    expect(res.status).toBe(404);
  });
});

describe("POST /api/sessions", () => {
  it("creates a conversation session using the profile/default duration", async () => {
    const res = await createSession();
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ status: "created", durationLimitMinutes: expect.any(Number) });
  });

  it("lets the request choose 5-30 minutes and rejects values outside the range", async () => {
    const ok = await (await createSession({ scenarioId: WEEKEND, mode: "conversation", durationMinutes: 7 })).json();
    expect(ok.durationLimitMinutes).toBe(7);
    expect((await createSession({ scenarioId: WEEKEND, mode: "conversation", durationMinutes: 45 })).status).toBe(400);
  });

  it("rejects think mode in M1, unknown scenarios and unknown fields", async () => {
    const think = await createSession({ scenarioId: WEEKEND, mode: "think" });
    expect(think.status).toBe(400);
    expect(await think.json()).toMatchObject({ code: "invalid_request", retryable: false });
    expect((await createSession({ scenarioId: "6a1f0c2e-0099-4000-8000-000000000099", mode: "conversation" })).status).toBe(400);
    expect((await createSession({ scenarioId: WEEKEND, mode: "conversation", extra: 1 })).status).toBe(400);
  });

  it("caps the payload size", async () => {
    const res = await sessionsRoute.POST(post("/api/sessions", undefined, JSON.stringify({ scenarioId: "x".repeat(5000) })));
    expect(res.status).toBe(413);
  });

  it("rate limits daily sessions with a retryable 429", async () => {
    for (let i = 0; i < 3; i++) expect((await createSession()).status).toBe(201);
    const res = await createSession();
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: "rate_limited", retryable: true });
  });

  it("counts the daily limit per user, resetting at UTC midnight", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T23:00:00Z"));
    for (let i = 0; i < 3; i++) await createSession();
    expect((await createSession()).status).toBe(429);
    vi.setSystemTime(new Date("2026-12-13T00:01:00Z"));
    expect((await createSession()).status).toBe(201);
  });
});

describe("POST /api/sessions/:id/realtime", () => {
  it("returns the mock config (no secret) and marks the session active once", async () => {
    const created = await (await createSession()).json();
    const res = await realtimeRoute.POST(post("/x"), ctx({ id: created.id }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({ mode: "mock" });
    expect(body).not.toHaveProperty("clientSecret");
    const first = await store.getSession({ id: MOCK_USER_ID, email: "", mock: true }, created.id);
    expect(first).toMatchObject({ status: "active" });
    await realtimeRoute.POST(post("/x"), ctx({ id: created.id }));
    const second = await store.getSession({ id: MOCK_USER_ID, email: "", mock: true }, created.id);
    expect(second!.startedAt).toBe(first!.startedAt);
  });

  it("rate limits secret emission per hour", async () => {
    const created = await (await createSession()).json();
    for (let i = 0; i < 5; i++) expect((await realtimeRoute.POST(post("/x"), ctx({ id: created.id }))).status).toBe(200);
    const res = await realtimeRoute.POST(post("/x"), ctx({ id: created.id }));
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ code: "rate_limited", retryable: true });
  });

  it("refuses to issue a secret after the server-side time limit (limit + 2 min grace)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T10:00:00Z"));
    const created = await (await createSession({ scenarioId: WEEKEND, mode: "conversation", durationMinutes: 5 })).json();
    await realtimeRoute.POST(post("/x"), ctx({ id: created.id }));

    vi.setSystemTime(new Date("2026-12-12T10:06:59Z")); // inside 5 min + 2 min grace
    expect((await realtimeRoute.POST(post("/x"), ctx({ id: created.id }))).status).toBe(200);

    vi.setSystemTime(new Date("2026-12-12T10:07:01Z"));
    const res = await realtimeRoute.POST(post("/x"), ctx({ id: created.id }));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "session_time_limit" });
    const stored = await store.getSession({ id: MOCK_USER_ID, email: "", mock: true }, created.id);
    expect(stored).toMatchObject({ status: "ending", activeSeconds: 300 });
  });
});

describe("POST /api/sessions/:id/turns", () => {
  it("stores turns and treats a repeated eventId as a 200 duplicate", async () => {
    const id = await startSession();
    const first = await sendTurn(id, { eventId: "item_1:0", role: "user", text: "I go to the beach." });
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody).toMatchObject({ eventId: "item_1:0", duplicate: false });

    const again = await sendTurn(id, { eventId: "item_1:0", role: "user", text: "I go to the beach." });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ id: firstBody.id, duplicate: true });

    const detail = await (await sessionRoute.GET(new Request("http://localhost/x"), ctx({ id }))).json();
    expect(detail.turns).toHaveLength(1);
  });

  it("validates turns and caps the body", async () => {
    const id = await startSession();
    expect((await sendTurn(id, { eventId: "e", role: "system", text: "x" })).status).toBe(400);
    expect((await sendTurn(id, { eventId: "e", role: "user", text: "a".repeat(4001) })).status).toBe(400);
    const huge = await turnsRoute.POST(post("/x", undefined, JSON.stringify({ eventId: "e", role: "user", text: "a".repeat(30_000) })), ctx({ id }));
    expect(huge.status).toBe(413);
  });

  it("rejects turns before the session starts and after it ended", async () => {
    const created = await (await createSession()).json();
    expect((await sendTurn(created.id, { eventId: "e", role: "user", text: "Hi" })).status).toBe(409);
  });

  it("rejects turns after the server-side time limit and finalizes the session", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T10:00:00Z"));
    const created = await (await createSession({ scenarioId: WEEKEND, mode: "conversation", durationMinutes: 5 })).json();
    await realtimeRoute.POST(post("/x"), ctx({ id: created.id }));
    expect((await sendTurn(created.id, { eventId: "a", role: "user", text: "Inside the limit" })).status).toBe(200);

    vi.setSystemTime(new Date("2026-12-12T10:08:00Z"));
    const res = await sendTurn(created.id, { eventId: "b", role: "user", text: "Too late" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "session_time_limit", retryable: false });
    expect(await store.getSession({ id: MOCK_USER_ID, email: "", mock: true }, created.id)).toMatchObject({ status: "ending" });
    expect((await sendTurn(created.id, { eventId: "c", role: "user", text: "Still late" })).status).toBe(409);
  });
});

describe("finish, analyze and flagging", () => {
  async function conversation() {
    const id = await startSession();
    await sendTurn(id, { eventId: "i1:0", role: "assistant", text: "What did you do last weekend?" });
    await sendTurn(id, { eventId: "i2:0", role: "user", text: "I go to the beach with my family and we eat fish." });
    await sendTurn(id, { eventId: "i3:0", role: "user", text: "It was delicious, honestly the best I had in months." });
    return id;
  }
  const finish = (id: string, body: unknown = { transcriptComplete: true, reason: "user" }) =>
    finishRoute.POST(post(`/api/sessions/${id}/finish`, body), ctx({ id }));

  it("finishes, analyzes with real turn ids and persists a verified mock report", async () => {
    const id = await conversation();
    const res = await finish(id);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("completed");
    expect(body.modelVersion).toBe("mock-model");

    const detail = await (await sessionRoute.GET(new Request("http://localhost/x"), ctx({ id }))).json();
    const userTurnIds = detail.turns.filter((t: { role: string }) => t.role === "user").map((t: { id: string }) => t.id);
    expect(detail.session).toMatchObject({ status: "completed", transcriptComplete: true });
    expect(detail.report.payload.corrections).toHaveLength(1);
    expect(userTurnIds).toContain(detail.report.payload.corrections[0].turnId);
    expect(detail.report.payload.pronunciation).toEqual({ status: "not_assessed", assessmentIds: [] });
    expect(detail.report.promptVersion).toBe("mock-v1");
  });

  it("is idempotent: a second finish returns the same report and creates nothing new", async () => {
    const id = await conversation();
    const first = await (await finish(id)).json();
    const second = await finish(id, { transcriptComplete: false, reason: "connection_lost" });
    expect(second.status).toBe(200);
    const secondBody = await second.json();
    expect(secondBody.report.createdAt).toBe(first.report.createdAt);
    expect(secondBody.report.payload).toEqual(first.report.payload);
    const detail = await (await sessionRoute.GET(new Request("http://localhost/x"), ctx({ id }))).json();
    expect(detail.session.transcriptComplete).toBe(true); // the first close wins
  });

  it("marks the transcript incomplete when the reason is not user or the client says so", async () => {
    const lost = await conversation();
    await finish(lost, { transcriptComplete: true, reason: "connection_lost" });
    const flagged = await conversation();
    await finish(flagged, { transcriptComplete: false, reason: "user" });
    for (const id of [lost, flagged]) {
      const detail = await (await sessionRoute.GET(new Request("http://localhost/x"), ctx({ id }))).json();
      expect(detail.session.transcriptComplete).toBe(false);
    }
  });

  it("validates the finish body", async () => {
    const id = await conversation();
    expect((await finish(id, { transcriptComplete: true, reason: "because" })).status).toBe(400);
    expect((await finish(id, { reason: "user" })).status).toBe(400);
  });

  it("analyze returns the existing report and refuses unfinished sessions", async () => {
    const id = await conversation();
    expect((await analyzeRoute.POST(post("/x"), ctx({ id }))).status).toBe(409);
    const first = await (await finish(id)).json();
    const again = await (await analyzeRoute.POST(post("/x"), ctx({ id }))).json();
    expect(again.report.createdAt).toBe(first.report.createdAt);
  });

  it("excludes flagged turns from analysis", async () => {
    const id = await conversation();
    const detail = await (await sessionRoute.GET(new Request("http://localhost/x"), ctx({ id }))).json();
    const beachTurn = detail.turns.find((t: { text: string }) => t.text.includes("I go to the beach"));
    const flag = await turnRoute.PATCH(patch("/x", { flaggedIncorrect: true }), ctx({ id, turnId: beachTurn.id }));
    expect(await flag.json()).toEqual({ id: beachTurn.id, flaggedIncorrect: true });
    expect((await turnRoute.PATCH(patch("/x", { flaggedIncorrect: "yes" }), ctx({ id, turnId: beachTurn.id }))).status).toBe(400);

    await finish(id);
    const after = await (await sessionRoute.GET(new Request("http://localhost/x"), ctx({ id }))).json();
    expect(after.report.payload.corrections).toEqual([]);
  });

  it("produces an honest empty report without calling a provider when there is no learner speech", async () => {
    const id = await startSession();
    await sendTurn(id, { eventId: "i1:0", role: "assistant", text: "Hello! What did you do?" });
    const body = await (await finish(id, { transcriptComplete: false, reason: "connection_lost" })).json();
    expect(body.status).toBe("completed");
    expect(body.report.payload).toMatchObject({ corrections: [], strengths: [], chunks: [], exercises: [] });
    expect(body.report.promptVersion).toBe("empty-v1");
  });

  it("does not store raw transcripts in logs", async () => {
    const spies = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const id = await conversation();
    await finish(id);
    const printed = spies.flatMap((s) => s.mock.calls.flat()).join(" ");
    expect(printed).not.toContain("beach");
  });
});

describe("GET /api/sessions/:id", () => {
  it("returns session, turns and report with no-store", async () => {
    const id = await startSession();
    const res = await sessionRoute.GET(new Request("http://localhost/x"), ctx({ id }));
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ session: { id, status: "active" }, turns: [], report: null });
  });
});
