import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ReportView } from "@/components/session/report-view";
import { SessionActions } from "@/components/session/session-actions";
import { TranscriptList } from "@/components/session/transcript-list";
import { requireUser } from "@/lib/auth/session";
import { findScenario } from "@/lib/learning/scenarios";
import { MOCK_LABEL } from "@/lib/providers/mock/fixtures";
import { getSessionDeps } from "@/lib/sessions/deps";
import { getDetail } from "@/lib/sessions/service";
import { isMockModel } from "@/lib/sessions/types";

function formatUtc(iso: string) {
  return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

async function SessionReport({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const user = await requireUser();
  const result = await getDetail(getSessionDeps(), user, id);
  if (!result.ok) notFound();
  const { session, turns, report } = result.value;
  const scenario = findScenario(session.scenarioId);
  const mockData = isMockModel(session.modelVersion);
  const minutes = Math.round(session.activeSeconds / 60);

  return (
    <section aria-labelledby="page-title" className="space-y-6">
      <div className="space-y-1">
        <h1 id="page-title" className="text-2xl font-bold">
          Session report
        </h1>
        <p className="text-muted" data-testid="session-meta">
          {scenario?.title ?? "Conversation"} · {formatUtc(session.createdAt)}
          {session.activeSeconds > 0 ? ` · ${minutes < 1 ? "under 1" : minutes} min` : ""}
        </p>
        {mockData && (
          <p data-testid="report-mock-label" className="rounded-md bg-amber-100 p-2 text-sm font-semibold text-black">
            {MOCK_LABEL}
          </p>
        )}
        {!session.transcriptComplete && session.status !== "created" && session.status !== "active" && (
          <p className="text-sm text-muted" data-testid="transcript-incomplete">
            Transcript marked incomplete: the connection ended early or some speech could not be transcribed. Transcripción incompleta.
          </p>
        )}
      </div>

      {report ? (
        <ReportView report={report.payload} turns={Object.fromEntries(turns.map((t) => [t.id, { text: t.text, flaggedIncorrect: t.flaggedIncorrect }]))} />
      ) : session.status === "recoverable_error" ? (
        <div role="alert" className="space-y-3 rounded-lg border border-red-500 bg-surface p-4" data-testid="report-error">
          <p className="font-semibold">The report could not be generated. Your transcript is saved.</p>
          <SessionActions sessionId={session.id} kind="retry_analysis" />
        </div>
      ) : session.status === "analyzing" ? (
        <div className="space-y-3 rounded-lg border border-border bg-surface p-4" data-testid="report-analyzing">
          <p className="font-semibold">Analyzing this session…</p>
          <p className="text-sm text-muted">If this takes longer than a minute, retry.</p>
          <SessionActions sessionId={session.id} kind="retry_analysis" />
        </div>
      ) : (
        <div className="space-y-3 rounded-lg border border-border bg-surface p-4" data-testid="report-unfinished">
          <p className="font-semibold">This session was not finished.</p>
          <SessionActions sessionId={session.id} kind="finish" />
        </div>
      )}

      <section aria-labelledby="transcript-title" className="space-y-2">
        <h2 id="transcript-title" className="text-lg font-semibold">
          Transcript
        </h2>
        <p className="text-sm text-muted">
          Transcripts come from speech recognition and may contain mistakes. Flag a turn if it does not match what you said; flagged turns are excluded from analysis.
        </p>
        <TranscriptList
          sessionId={session.id}
          turns={turns.map((t) => ({ id: t.id, role: t.role, text: t.text, flaggedIncorrect: t.flaggedIncorrect }))}
        />
      </section>

      <Link href="/progress" className="inline-block min-h-11 py-2 underline">
        Back to history
      </Link>
    </section>
  );
}

export default function SessionReportPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="text-muted">Loading report…</p>}>
      <SessionReport params={params} />
    </Suspense>
  );
}
