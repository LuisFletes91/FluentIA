import type { SessionStatus } from "@/lib/contracts/api";
import type { Report } from "@/lib/contracts/report";

/** Domain types shared by the repository, services, API responses and pages. */
export type SessionRecord = {
  id: string;
  scenarioId: string;
  mode: "conversation" | "think";
  status: SessionStatus;
  durationLimitMinutes: number;
  startedAt: string | null;
  endedAt: string | null;
  activeSeconds: number;
  transcriptComplete: boolean;
  modelVersion: string | null;
  createdAt: string;
};

export type TurnRecord = {
  id: string;
  eventId: string;
  role: "user" | "assistant";
  text: string;
  startMs: number | null;
  endMs: number | null;
  flaggedIncorrect: boolean;
  createdAt: string;
};

export type ReportRecord = {
  payload: Report;
  schemaVersion: number;
  promptVersion: string;
  createdAt: string;
};

export type SessionDetail = {
  session: SessionRecord;
  turns: TurnRecord[];
  report: ReportRecord | null;
};

export function isMockModel(modelVersion: string | null): boolean {
  return modelVersion !== null && modelVersion.startsWith("mock");
}
