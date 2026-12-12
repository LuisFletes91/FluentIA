import { buildConversationInstructions } from "@/lib/ai/prompts";
import { verifyReport } from "@/lib/ai/verify-report";
import type { ApiErrorBody } from "@/lib/api/errors";
import type { AuthUser } from "@/lib/auth/types";
import type { FinishRequest, SessionStatus, TurnRequest } from "@/lib/contracts/api";
import { reportSchema } from "@/lib/contracts/report";
import type { SessionRepository } from "@/lib/data/session-repository";
import type { ServerEnv } from "@/lib/env";
import { findScenario } from "@/lib/learning/scenarios";
import { MOCK_MODEL } from "@/lib/providers/mock";
import { ProviderError, type Providers } from "@/lib/providers/types";
import type { ReportRecord, SessionDetail, SessionRecord, TurnRecord } from "@/lib/sessions/types";

/**
 * Session business rules (limits, lifecycle, analysis). Route handlers stay
 * thin and call these functions; tests can inject an in-memory repository,
 * mock providers and a fixed clock.
 */
export type SessionDeps = {
  repo: SessionRepository;
  providers: Providers;
  env: ServerEnv;
  now?: () => Date;
};

export type ServiceError = Pick<ApiErrorBody, "code" | "message" | "retryable">;
export type Result<T> = { ok: true; value: T } | { ok: false; error: ServiceError };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = (code: ServiceError["code"], message: string, retryable = false): Result<never> => ({
  ok: false,
  error: { code, message, retryable },
});

/** Grace after the configured limit before the server stops accepting turns and secrets. */
export const SESSION_GRACE_MS = 2 * 60_000;
const HOUR_MS = 60 * 60_000;
const NOT_FOUND = "Session not found.";

const clock = (deps: SessionDeps) => (deps.now ?? (() => new Date()))();

export function utcDayStart(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

/** Epoch ms after which the server refuses turns/secrets, or null if the session never started. */
export function sessionDeadlineMs(session: Pick<SessionRecord, "startedAt" | "durationLimitMinutes">): number | null {
  if (!session.startedAt) return null;
  return Date.parse(session.startedAt) + session.durationLimitMinutes * 60_000 + SESSION_GRACE_MS;
}

export function isPastDeadline(session: Pick<SessionRecord, "startedAt" | "durationLimitMinutes">, nowMs: number): boolean {
  const deadline = sessionDeadlineMs(session);
  return deadline !== null && nowMs > deadline;
}

/** Moves an over-limit active session to "ending" (to be finished by the client or by finish). */
async function finalizeExpired(deps: SessionDeps, user: AuthUser, session: SessionRecord): Promise<void> {
  if (session.status !== "active") return;
  const limitEnd = Date.parse(session.startedAt!) + session.durationLimitMinutes * 60_000;
  await deps.repo.updateSession(user, session.id, {
    status: "ending",
    endedAt: new Date(limitEnd).toISOString(),
    activeSeconds: session.durationLimitMinutes * 60,
  });
}

const TIME_LIMIT_ERROR = fail(
  "session_time_limit",
  "The session time limit was reached. End the session to get your report.",
);

function mapProviderError(error: unknown, kind: "provider_error" | "analysis_failed"): Result<never> {
  if (error instanceof ProviderError) {
    if (error.code === "paid_calls_not_authorized") return fail("paid_calls_not_authorized", error.message);
    if (error.code === "provider_not_configured") return fail("provider_not_configured", error.message);
    if (error.code === "not_implemented") return fail("provider_not_configured", error.message);
    if (error.code === "timeout") return fail(kind, "The provider took too long. Try again.", true);
    if (error.code === "invalid_output") return fail(kind, "The provider returned an invalid result. Try again.", true);
    return fail(kind, "The provider is unavailable. Try again.", true);
  }
  return fail(kind, "Something went wrong. Try again.", true);
}

// ---------------------------------------------------------------------------

export async function createSession(
  deps: SessionDeps,
  user: AuthUser,
  input: { scenarioId: string; mode: string; durationMinutes?: number },
  profileSessionMinutes?: number,
): Promise<Result<SessionRecord>> {
  if (input.mode !== "conversation") return fail("invalid_request", "Only conversation sessions are available right now.");
  if (!findScenario(input.scenarioId)) return fail("invalid_request", "Unknown scenario.");

  const used = await deps.repo.countSessionsSince(user, utcDayStart(clock(deps)));
  if (used >= deps.env.FLUENTAI_MAX_DAILY_SESSIONS) {
    return fail("rate_limited", `Daily session limit reached (${deps.env.FLUENTAI_MAX_DAILY_SESSIONS}). Try again tomorrow (UTC).`, true);
  }
  const durationLimitMinutes = input.durationMinutes ?? profileSessionMinutes ?? deps.env.FLUENTAI_SESSION_DEFAULT_MINUTES;
  return ok(await deps.repo.createSession(user, { scenarioId: input.scenarioId, durationLimitMinutes }));
}

export type RealtimeConfig =
  | { mode: "mock"; expiresAt: string; model: string; durationLimitMinutes: number }
  | { mode: "live"; clientSecret: string; expiresAt: string; model: string; durationLimitMinutes: number };

export async function issueRealtime(deps: SessionDeps, user: AuthUser, sessionId: string): Promise<Result<RealtimeConfig>> {
  const session = await deps.repo.getSession(user, sessionId);
  if (!session) return fail("not_found", NOT_FOUND);
  if (session.status !== "created" && session.status !== "active") {
    return fail("session_closed", "This session is no longer accepting a voice connection.");
  }
  const now = clock(deps);
  if (isPastDeadline(session, now.getTime())) {
    await finalizeExpired(deps, user, session);
    return TIME_LIMIT_ERROR;
  }
  const issued = await deps.repo.countSecretIssuancesSince(user, new Date(now.getTime() - HOUR_MS).toISOString());
  if (issued >= deps.env.FLUENTAI_MAX_REALTIME_SECRETS_PER_HOUR) {
    return fail("rate_limited", "Too many voice connections this hour. Try again later.", true);
  }
  const scenario = findScenario(session.scenarioId);
  if (!scenario) return fail("internal_error", "Scenario not found.");

  let secret;
  try {
    secret = await deps.providers.realtime.createClientSecret({
      sessionId: session.id,
      instructions: buildConversationInstructions(scenario),
      userId: user.id,
    });
  } catch (error) {
    return mapProviderError(error, "provider_error");
  }
  await deps.repo.recordSecretIssuance(user);
  if (session.status === "created") {
    await deps.repo.updateSession(user, session.id, { status: "active", startedAt: now.toISOString() });
  }
  const common = { expiresAt: secret.expiresAt, model: secret.model, durationLimitMinutes: session.durationLimitMinutes };
  return ok(
    secret.source === "mock"
      ? { mode: "mock", ...common }
      : { mode: "live", clientSecret: secret.value, ...common },
  );
}

export async function addTurn(
  deps: SessionDeps,
  user: AuthUser,
  sessionId: string,
  input: TurnRequest,
): Promise<Result<{ id: string; eventId: string; duplicate: boolean }>> {
  const session = await deps.repo.getSession(user, sessionId);
  if (!session) return fail("not_found", NOT_FOUND);
  if (session.status !== "active") return fail("session_closed", "This session is not accepting turns.");
  if (isPastDeadline(session, clock(deps).getTime())) {
    await finalizeExpired(deps, user, session);
    return TIME_LIMIT_ERROR;
  }
  const { turn, duplicate } = await deps.repo.addTurn(user, sessionId, input);
  return ok({ id: turn.id, eventId: turn.eventId, duplicate });
}

export async function flagTurn(
  deps: SessionDeps,
  user: AuthUser,
  sessionId: string,
  turnId: string,
  flagged: boolean,
): Promise<Result<TurnRecord>> {
  const turn = await deps.repo.flagTurn(user, sessionId, turnId, flagged);
  return turn ? ok(turn) : fail("not_found", "Turn not found.");
}

export async function getDetail(deps: SessionDeps, user: AuthUser, sessionId: string): Promise<Result<SessionDetail>> {
  const session = await deps.repo.getSession(user, sessionId);
  if (!session) return fail("not_found", NOT_FOUND);
  const [turns, report] = await Promise.all([deps.repo.listTurns(user, sessionId), deps.repo.getReport(user, sessionId)]);
  return ok({ session, turns, report });
}

// ---------------------------------------------------------------------------
// Finish and analysis

export type AnalysisOutcome =
  | { status: "completed"; report: ReportRecord; modelVersion: string | null }
  | { status: "analyzing" };

async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ProviderError("timeout", "Analysis timed out."));
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function markStatus(deps: SessionDeps, user: AuthUser, id: string, status: SessionStatus, modelVersion?: string | null) {
  try {
    await deps.repo.updateSession(user, id, { status, ...(modelVersion !== undefined ? { modelVersion } : {}) });
  } catch {
    // Best effort while already handling another failure.
  }
}

async function runAnalysis(deps: SessionDeps, user: AuthUser, session: SessionRecord): Promise<Result<AnalysisOutcome>> {
  await deps.repo.updateSession(user, session.id, { status: "analyzing" });
  try {
    const turns = await deps.repo.listTurns(user, session.id);
    // Turns the learner flagged as wrong transcription are excluded from analysis.
    const usable = turns.filter((turn) => !turn.flaggedIncorrect);
    const hasLearnerSpeech = usable.some((turn) => turn.role === "user");

    let reportPayload;
    let promptVersion: string;
    let model: string;
    if (!hasLearnerSpeech) {
      // Too little evidence: say so instead of asking a model to invent findings.
      reportPayload = reportSchema.parse({
        schemaVersion: 1,
        summaryEs: "No hubo suficiente habla del estudiante en la transcripción para generar correcciones.",
        corrections: [],
        strengths: [],
        chunks: [],
        exercises: [],
        pronunciation: { status: "not_assessed", assessmentIds: [] },
      });
      promptVersion = "empty-v1";
      model = deps.providers.analysis.source === "mock" ? MOCK_MODEL : "none";
    } else {
      const result = await withTimeout(
        (signal) =>
          deps.providers.analysis.analyzeTranscript({
            sessionId: session.id,
            turns: usable.map((turn) => ({ id: turn.id, role: turn.role, text: turn.text })),
            signal,
          }),
        deps.env.FLUENTAI_ANALYSIS_TIMEOUT_MS,
      );
      const parsed = reportSchema.safeParse(result.report);
      if (!parsed.success) throw new ProviderError("invalid_output", "Report failed validation.");
      reportPayload = verifyReport(parsed.data, turns).report;
      promptVersion = result.promptVersion;
      model = result.model;
    }

    const saved = await deps.repo.saveReport(user, session.id, {
      payload: reportPayload,
      schemaVersion: reportPayload.schemaVersion,
      promptVersion,
    });
    await deps.repo.updateSession(user, session.id, { status: "completed", modelVersion: model });
    return ok({ status: "completed", report: saved, modelVersion: model });
  } catch (error) {
    await markStatus(deps, user, session.id, "recoverable_error");
    return mapProviderError(error, "analysis_failed");
  }
}

async function completedOutcome(deps: SessionDeps, user: AuthUser, session: SessionRecord, report: ReportRecord) {
  if (session.status !== "completed") await deps.repo.updateSession(user, session.id, { status: "completed" });
  return ok<AnalysisOutcome>({ status: "completed", report, modelVersion: session.modelVersion });
}

export async function finishSession(
  deps: SessionDeps,
  user: AuthUser,
  sessionId: string,
  input: FinishRequest,
): Promise<Result<AnalysisOutcome>> {
  const session = await deps.repo.getSession(user, sessionId);
  if (!session) return fail("not_found", NOT_FOUND);

  const existing = await deps.repo.getReport(user, sessionId);
  if (existing) return completedOutcome(deps, user, session, existing);
  if (session.status === "analyzing") return ok({ status: "analyzing" });
  if (session.status === "recoverable_error") return runAnalysis(deps, user, session);

  // First close: created / active / ending.
  const now = clock(deps);
  const startedMs = session.startedAt ? Date.parse(session.startedAt) : null;
  const capMs = startedMs === null ? null : startedMs + session.durationLimitMinutes * 60_000 + SESSION_GRACE_MS;
  const endedMs = session.endedAt ? Date.parse(session.endedAt) : Math.min(now.getTime(), capMs ?? now.getTime());
  const activeSeconds = startedMs === null ? 0 : Math.max(0, Math.floor((endedMs - startedMs) / 1000));
  const complete = input.transcriptComplete && input.reason === "user" && session.status !== "ending";
  const closed = await deps.repo.updateSession(user, sessionId, {
    endedAt: new Date(Math.max(endedMs, startedMs ?? endedMs)).toISOString(),
    activeSeconds,
    transcriptComplete: complete,
  });
  return runAnalysis(deps, user, closed ?? session);
}

export async function analyzeSession(deps: SessionDeps, user: AuthUser, sessionId: string): Promise<Result<AnalysisOutcome>> {
  const session = await deps.repo.getSession(user, sessionId);
  if (!session) return fail("not_found", NOT_FOUND);
  const existing = await deps.repo.getReport(user, sessionId);
  if (existing) return completedOutcome(deps, user, session, existing);
  if (session.status === "created" || session.status === "active" || session.status === "ending") {
    return fail("conflict", "Finish the session before requesting analysis.");
  }
  return runAnalysis(deps, user, session);
}
