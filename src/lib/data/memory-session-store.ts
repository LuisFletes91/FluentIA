import { randomUUID } from "node:crypto";
import type { AuthUser } from "@/lib/auth/types";
import type { NewReport, NewTurn, SessionPatch, SessionRepository } from "@/lib/data/session-repository";
import type { ReportRecord, SessionRecord, TurnRecord } from "@/lib/sessions/types";

type Store = {
  sessions: Map<string, SessionRecord & { userId: string }>;
  turns: Map<string, (TurnRecord & { userId: string; sessionId: string })[]>;
  reports: Map<string, ReportRecord & { userId: string }>;
  secretIssuances: { userId: string; at: number }[];
};

/**
 * MOCK STORE: in-memory sessions for FLUENTAI_MODE=mock. Data lives in the
 * server process (shared through globalThis across Next module instances) and
 * is lost on restart. Live mode uses Supabase and persistent counters.
 */
export function createMemorySessionStore(): SessionRepository & { reset(): void } {
  const globalKey = "__fluentaiMockSessions" as const;
  const holder = globalThis as typeof globalThis & { [globalKey]?: Store };
  const fresh = (): Store => ({ sessions: new Map(), turns: new Map(), reports: new Map(), secretIssuances: [] });
  const store: Store = (holder[globalKey] ??= fresh());

  const owned = (user: AuthUser, id: string) => {
    const session = store.sessions.get(id);
    return session && session.userId === user.id ? session : undefined;
  };
  const strip = <T extends { userId: string }>(record: T): Omit<T, "userId"> => {
    const { userId, ...rest } = record;
    void userId;
    return structuredClone(rest);
  };
  const stripTurn = (turn: TurnRecord & { userId: string; sessionId: string }): TurnRecord => {
    const { userId, sessionId, ...rest } = turn;
    void userId;
    void sessionId;
    return structuredClone(rest);
  };

  return {
    async countSessionsSince(user, sinceIso) {
      const since = Date.parse(sinceIso);
      return [...store.sessions.values()].filter((s) => s.userId === user.id && Date.parse(s.createdAt) >= since).length;
    },
    async countSecretIssuancesSince(user, sinceIso) {
      const since = Date.parse(sinceIso);
      return store.secretIssuances.filter((e) => e.userId === user.id && e.at >= since).length;
    },
    async recordSecretIssuance(user) {
      store.secretIssuances.push({ userId: user.id, at: Date.now() });
    },

    async createSession(user, input) {
      const record = {
        id: randomUUID(),
        userId: user.id,
        scenarioId: input.scenarioId,
        mode: "conversation" as const,
        status: "created" as const,
        durationLimitMinutes: input.durationLimitMinutes,
        startedAt: null,
        endedAt: null,
        activeSeconds: 0,
        transcriptComplete: false,
        modelVersion: null,
        createdAt: new Date().toISOString(),
      };
      store.sessions.set(record.id, record);
      return strip(record);
    },
    async getSession(user, id) {
      const session = owned(user, id);
      return session ? strip(session) : null;
    },
    async updateSession(user, id, patch: SessionPatch) {
      const session = owned(user, id);
      if (!session) return null;
      Object.assign(session, patch);
      return strip(session);
    },
    async listSessions(user, limit) {
      return [...store.sessions.values()]
        .filter((s) => s.userId === user.id)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, limit)
        .map(strip);
    },

    async listTurns(user, sessionId) {
      if (!owned(user, sessionId)) return [];
      return (store.turns.get(sessionId) ?? []).map(stripTurn);
    },
    async addTurn(user, sessionId, turn: NewTurn) {
      if (!owned(user, sessionId)) throw new Error("Session not found.");
      const list = store.turns.get(sessionId) ?? [];
      const existing = list.find((t) => t.eventId === turn.eventId);
      if (existing) return { turn: stripTurn(existing), duplicate: true };
      const record = {
        id: randomUUID(),
        userId: user.id,
        sessionId,
        eventId: turn.eventId,
        role: turn.role,
        text: turn.text,
        startMs: turn.startMs ?? null,
        endMs: turn.endMs ?? null,
        flaggedIncorrect: false,
        createdAt: new Date().toISOString(),
      };
      list.push(record);
      store.turns.set(sessionId, list);
      return { turn: stripTurn(record), duplicate: false };
    },
    async flagTurn(user, sessionId, turnId, flagged) {
      if (!owned(user, sessionId)) return null;
      const turn = (store.turns.get(sessionId) ?? []).find((t) => t.id === turnId);
      if (!turn) return null;
      turn.flaggedIncorrect = flagged;
      return stripTurn(turn);
    },

    async getReport(user, sessionId) {
      const report = store.reports.get(sessionId);
      return report && report.userId === user.id && owned(user, sessionId) ? strip(report) : null;
    },
    async saveReport(user, sessionId, report: NewReport) {
      if (!owned(user, sessionId)) throw new Error("Session not found.");
      const existing = store.reports.get(sessionId);
      if (existing) return strip(existing);
      const record = { ...structuredClone(report), userId: user.id, createdAt: new Date().toISOString() };
      store.reports.set(sessionId, record);
      return strip(record);
    },

    reset() {
      store.sessions.clear();
      store.turns.clear();
      store.reports.clear();
      store.secretIssuances.length = 0;
    },
  };
}
