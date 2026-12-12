import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getSessionRepository } from "@/lib/data/session-repository";
import { findScenario } from "@/lib/learning/scenarios";
import { isMockModel } from "@/lib/sessions/types";

const STATUS_LABEL: Record<string, string> = {
  created: "Not started",
  active: "Not finished",
  ending: "Not finished",
  analyzing: "Analyzing",
  completed: "Report ready",
  recoverable_error: "Report failed — retry",
};

async function SessionHistory() {
  const user = await requireUser();
  const sessions = await getSessionRepository().listSessions(user, 50);

  if (sessions.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-surface p-4" data-testid="progress-empty">
        <p className="font-semibold">No sessions yet.</p>
        <p className="mt-1 text-sm text-muted">
          Todavía no hay datos. Las métricas reales (minutos, sesiones, errores recurrentes) aparecerán cuando completes
          sesiones. FluentAI no calcula un porcentaje de C1 ni emite certificaciones.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <h2 className="text-lg font-semibold">Session history</h2>
      <ul className="space-y-2" data-testid="session-history">
        {sessions.map((session) => (
          <li key={session.id}>
            <Link href={`/sessions/${session.id}`} className="block min-h-11 rounded-lg border border-border bg-surface p-3" data-testid="session-link">
              <span className="font-medium">{findScenario(session.scenarioId)?.title ?? "Conversation"}</span>
              <span className="block text-sm text-muted">
                {session.createdAt.slice(0, 16).replace("T", " ")} UTC · {STATUS_LABEL[session.status] ?? session.status}
                {isMockModel(session.modelVersion) ? " · MOCK" : ""}
                {session.transcriptComplete ? "" : session.status === "completed" ? " · transcript incomplete" : ""}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ProgressPage() {
  return (
    <section aria-labelledby="page-title" className="space-y-4">
      <h1 id="page-title" className="text-2xl font-bold">
        Progress
      </h1>
      <p className="text-sm text-muted">
        Past conversations and their reports. Aggregate metrics (recurring errors, review outcomes) arrive in M2.
      </p>
      <Suspense fallback={<p className="text-muted">Loading history…</p>}>
        <SessionHistory />
      </Suspense>
    </section>
  );
}
