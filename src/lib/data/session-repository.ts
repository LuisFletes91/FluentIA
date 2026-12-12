import "server-only";
import { isMockMode } from "@/lib/env";
import { createMemorySessionStore } from "@/lib/data/memory-session-store";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { reportSchema, type Report } from "@/lib/contracts/report";
import type { SessionStatus } from "@/lib/contracts/api";
import type { AuthUser } from "@/lib/auth/types";
import type { ReportRecord, SessionRecord, TurnRecord } from "@/lib/sessions/types";

export type NewTurn = {
  eventId: string;
  role: "user" | "assistant";
  text: string;
  startMs?: number;
  endMs?: number;
};

export type SessionPatch = Partial<
  Pick<SessionRecord, "status" | "startedAt" | "endedAt" | "activeSeconds" | "transcriptComplete" | "modelVersion">
>;

export type NewReport = { payload: Report; schemaVersion: number; promptVersion: string };

/**
 * Persistence for sessions, turns and reports. Every method is scoped to the
 * given user: rows of other users are indistinguishable from missing rows.
 * Live: RLS-scoped Supabase client (never the service role). Mock: in-memory.
 */
export interface SessionRepository {
  /** Rate limiting counters (persistent in live mode). */
  countSessionsSince(user: AuthUser, sinceIso: string): Promise<number>;
  countSecretIssuancesSince(user: AuthUser, sinceIso: string): Promise<number>;
  recordSecretIssuance(user: AuthUser): Promise<void>;

  createSession(user: AuthUser, input: { scenarioId: string; durationLimitMinutes: number }): Promise<SessionRecord>;
  getSession(user: AuthUser, id: string): Promise<SessionRecord | null>;
  updateSession(user: AuthUser, id: string, patch: SessionPatch): Promise<SessionRecord | null>;
  listSessions(user: AuthUser, limit: number): Promise<SessionRecord[]>;

  listTurns(user: AuthUser, sessionId: string): Promise<TurnRecord[]>;
  /** Idempotent by (sessionId, eventId): a repeated event returns the stored turn with duplicate=true. */
  addTurn(user: AuthUser, sessionId: string, turn: NewTurn): Promise<{ turn: TurnRecord; duplicate: boolean }>;
  flagTurn(user: AuthUser, sessionId: string, turnId: string, flagged: boolean): Promise<TurnRecord | null>;

  getReport(user: AuthUser, sessionId: string): Promise<ReportRecord | null>;
  /** Idempotent: if a report already exists it is returned unchanged. */
  saveReport(user: AuthUser, sessionId: string, report: NewReport): Promise<ReportRecord>;
}

type SessionRow = {
  id: string;
  scenario_id: string;
  mode: "conversation" | "think";
  status: SessionStatus;
  duration_limit_minutes: number;
  started_at: string | null;
  ended_at: string | null;
  active_seconds: number;
  transcript_complete: boolean;
  model_version: string | null;
  created_at: string;
};

type TurnRow = {
  id: string;
  provider_event_id: string;
  role: "user" | "assistant";
  text: string;
  start_ms: number | null;
  end_ms: number | null;
  flagged_incorrect: boolean;
  created_at: string;
};

type ReportRow = { payload: unknown; schema_version: number; prompt_version: string; created_at: string };

const SESSION_COLUMNS =
  "id,scenario_id,mode,status,duration_limit_minutes,started_at,ended_at,active_seconds,transcript_complete,model_version,created_at";
const TURN_COLUMNS = "id,provider_event_id,role,text,start_ms,end_ms,flagged_incorrect,created_at";
const REPORT_COLUMNS = "payload,schema_version,prompt_version,created_at";

function sessionFromRow(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    scenarioId: row.scenario_id,
    mode: row.mode,
    status: row.status,
    durationLimitMinutes: row.duration_limit_minutes,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    activeSeconds: row.active_seconds,
    transcriptComplete: row.transcript_complete,
    modelVersion: row.model_version,
    createdAt: row.created_at,
  };
}

function turnFromRow(row: TurnRow): TurnRecord {
  return {
    id: row.id,
    eventId: row.provider_event_id,
    role: row.role,
    text: row.text,
    startMs: row.start_ms,
    endMs: row.end_ms,
    flaggedIncorrect: row.flagged_incorrect,
    createdAt: row.created_at,
  };
}

function reportFromRow(row: ReportRow): ReportRecord {
  return {
    payload: reportSchema.parse(row.payload),
    schemaVersion: row.schema_version,
    promptVersion: row.prompt_version,
    createdAt: row.created_at,
  };
}

function patchToRow(patch: SessionPatch): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.startedAt !== undefined) row.started_at = patch.startedAt;
  if (patch.endedAt !== undefined) row.ended_at = patch.endedAt;
  if (patch.activeSeconds !== undefined) row.active_seconds = patch.activeSeconds;
  if (patch.transcriptComplete !== undefined) row.transcript_complete = patch.transcriptComplete;
  if (patch.modelVersion !== undefined) row.model_version = patch.modelVersion;
  return row;
}

const USAGE_PROVIDER = "openai";
const USAGE_OPERATION_SECRET = "realtime_client_secret";

/** RLS-scoped repository: uses the signed-in user's session (publishable key), never the service role. */
const supabaseSessionRepository: SessionRepository = {
  async countSessionsSince(user, sinceIso) {
    const supabase = await createSupabaseServerClient();
    const { count, error } = await supabase
      .from("sessions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", sinceIso);
    if (error) throw new Error("Could not count sessions.");
    return count ?? 0;
  },
  async countSecretIssuancesSince(user, sinceIso) {
    const supabase = await createSupabaseServerClient();
    const { count, error } = await supabase
      .from("usage_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("provider", USAGE_PROVIDER)
      .eq("operation", USAGE_OPERATION_SECRET)
      .gte("created_at", sinceIso);
    if (error) throw new Error("Could not count secret issuances.");
    return count ?? 0;
  },
  async recordSecretIssuance(user) {
    const supabase = await createSupabaseServerClient();
    // Cost is unknown: leave estimated_cost null (SPEC: mark unknown estimates).
    const { error } = await supabase.from("usage_events").insert({
      user_id: user.id,
      provider: USAGE_PROVIDER,
      operation: USAGE_OPERATION_SECRET,
      units: 1,
      estimated_cost: null,
    });
    if (error) throw new Error("Could not record usage.");
  },

  async createSession(user, input) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("sessions")
      .insert({
        user_id: user.id,
        scenario_id: input.scenarioId,
        mode: "conversation",
        duration_limit_minutes: input.durationLimitMinutes,
      })
      .select(SESSION_COLUMNS)
      .single();
    if (error || !data) throw new Error("Could not create session.");
    return sessionFromRow(data as SessionRow);
  },
  async getSession(user, id) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("sessions")
      .select(SESSION_COLUMNS)
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw new Error("Could not load session.");
    return data ? sessionFromRow(data as SessionRow) : null;
  },
  async updateSession(user, id, patch) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("sessions")
      .update(patchToRow(patch))
      .eq("id", id)
      .eq("user_id", user.id)
      .select(SESSION_COLUMNS)
      .maybeSingle();
    if (error) throw new Error("Could not update session.");
    return data ? sessionFromRow(data as SessionRow) : null;
  },
  async listSessions(user, limit) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("sessions")
      .select(SESSION_COLUMNS)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw new Error("Could not list sessions.");
    return (data as SessionRow[]).map(sessionFromRow);
  },

  async listTurns(user, sessionId) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("turns")
      .select(TURN_COLUMNS)
      .eq("session_id", sessionId)
      .eq("user_id", user.id)
      .order("seq", { ascending: true });
    if (error) throw new Error("Could not load turns.");
    return (data as TurnRow[]).map(turnFromRow);
  },
  async addTurn(user, sessionId, turn) {
    const supabase = await createSupabaseServerClient();
    // ignoreDuplicates => ON CONFLICT DO NOTHING: no row returned for a repeated event.
    const { data, error } = await supabase
      .from("turns")
      .upsert(
        {
          session_id: sessionId,
          user_id: user.id,
          provider_event_id: turn.eventId,
          role: turn.role,
          text: turn.text,
          start_ms: turn.startMs ?? null,
          end_ms: turn.endMs ?? null,
        },
        { onConflict: "session_id,provider_event_id", ignoreDuplicates: true },
      )
      .select(TURN_COLUMNS);
    if (error) throw new Error("Could not save turn.");
    if (data && data.length > 0) return { turn: turnFromRow(data[0] as TurnRow), duplicate: false };

    const { data: existing, error: loadError } = await supabase
      .from("turns")
      .select(TURN_COLUMNS)
      .eq("session_id", sessionId)
      .eq("user_id", user.id)
      .eq("provider_event_id", turn.eventId)
      .single();
    if (loadError || !existing) throw new Error("Could not load existing turn.");
    return { turn: turnFromRow(existing as TurnRow), duplicate: true };
  },
  async flagTurn(user, sessionId, turnId, flagged) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("turns")
      .update({ flagged_incorrect: flagged })
      .eq("id", turnId)
      .eq("session_id", sessionId)
      .eq("user_id", user.id)
      .select(TURN_COLUMNS)
      .maybeSingle();
    if (error) throw new Error("Could not update turn.");
    return data ? turnFromRow(data as TurnRow) : null;
  },

  async getReport(user, sessionId) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("reports")
      .select(REPORT_COLUMNS)
      .eq("session_id", sessionId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw new Error("Could not load report.");
    return data ? reportFromRow(data as ReportRow) : null;
  },
  async saveReport(user, sessionId, report) {
    const supabase = await createSupabaseServerClient();
    // reports.session_id is unique: a concurrent or repeated save keeps the first report.
    const { error } = await supabase.from("reports").upsert(
      {
        session_id: sessionId,
        user_id: user.id,
        schema_version: report.schemaVersion,
        prompt_version: report.promptVersion,
        payload: report.payload,
      },
      { onConflict: "session_id", ignoreDuplicates: true },
    );
    if (error) throw new Error("Could not save report.");
    const saved = await this.getReport(user, sessionId);
    if (!saved) throw new Error("Could not load saved report.");
    return saved;
  },
};

const memoryStore = createMemorySessionStore();

export function getSessionRepository(): SessionRepository {
  return isMockMode() ? memoryStore : supabaseSessionRepository;
}
