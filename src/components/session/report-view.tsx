import type { Report } from "@/lib/contracts/report";

export type ReportTurnLookup = Record<string, { text: string; flaggedIncorrect: boolean }>;

const CATEGORY_LABEL: Record<string, string> = {
  grammar: "Grammar",
  vocabulary: "Vocabulary",
  word_order: "Word order",
  preposition: "Preposition",
  other: "Other",
};

const CONFIDENCE_LABEL: Record<string, string> = { high: "High confidence", medium: "Medium confidence", low: "Low confidence" };

export function ReportView({ report, turns }: { report: Report; turns: ReportTurnLookup }) {
  return (
    <div className="space-y-6" data-testid="report">
      <section aria-labelledby="summary-title" className="space-y-1">
        <h2 id="summary-title" className="text-lg font-semibold">
          Summary
        </h2>
        <p lang="es" data-testid="report-summary">
          {report.summaryEs}
        </p>
      </section>

      <section aria-labelledby="corrections-title" className="space-y-2">
        <h2 id="corrections-title" className="text-lg font-semibold">
          Corrections
        </h2>
        {report.corrections.length === 0 ? (
          <p className="text-sm text-muted" data-testid="no-corrections">
            No verified corrections for this session. Sin correcciones verificadas: no inventamos errores.
          </p>
        ) : (
          <ul className="space-y-3">
            {report.corrections.map((correction, index) => {
              const turn = turns[correction.turnId];
              return (
                <li key={`${correction.turnId}-${index}`} className="space-y-1 rounded-lg border border-border bg-surface p-3" data-testid="correction">
                  <p>
                    <span className="line-through decoration-red-500">{correction.original}</span>
                    <span aria-hidden="true"> → </span>
                    <span className="sr-only"> corrected to </span>
                    <strong>{correction.corrected}</strong>
                  </p>
                  <p lang="es" className="text-sm">
                    {correction.explanationEs}
                  </p>
                  {correction.c1Alternative && (
                    <p className="text-sm">
                      <span className="text-muted">C1-style alternative: </span>
                      {correction.c1Alternative}
                    </p>
                  )}
                  <p className="text-xs text-muted">
                    {CATEGORY_LABEL[correction.category]} · {CONFIDENCE_LABEL[correction.confidence]}
                    {correction.confidence === "low" && (
                      <strong lang="es" className="ml-1" data-testid="pending-confirmation">
                        · pendiente de confirmar
                      </strong>
                    )}
                  </p>
                  {turn?.flaggedIncorrect && (
                    <p className="text-xs text-muted">You marked this turn as incorrectly transcribed; treat this correction with caution.</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="strengths-title" className="space-y-2">
        <h2 id="strengths-title" className="text-lg font-semibold">
          Strengths
        </h2>
        {report.strengths.length === 0 ? (
          <p className="text-sm text-muted">Not enough evidence to list strengths.</p>
        ) : (
          <ul className="space-y-2">
            {report.strengths.map((strength, index) => (
              <li key={`${strength.turnId}-${index}`} className="rounded-lg border border-border bg-surface p-3" data-testid="strength">
                {turns[strength.turnId] && <p className="text-sm italic">&ldquo;{turns[strength.turnId]!.text}&rdquo;</p>}
                <p lang="es" className="text-sm">
                  {strength.explanationEs}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="chunks-title" className="space-y-2">
        <h2 id="chunks-title" className="text-lg font-semibold">
          Chunks to learn
        </h2>
        {report.chunks.length === 0 ? (
          <p className="text-sm text-muted">No chunks suggested.</p>
        ) : (
          <ul className="space-y-2">
            {report.chunks.map((chunk) => (
              <li key={chunk.expression} className="rounded-lg border border-border bg-surface p-3" data-testid="chunk">
                <p className="font-semibold">{chunk.expression}</p>
                <p lang="es" className="text-sm">
                  {chunk.meaningEs}
                </p>
                <p className="text-sm text-muted">{chunk.example}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="exercises-title" className="space-y-2">
        <h2 id="exercises-title" className="text-lg font-semibold">
          Next exercises
        </h2>
        {report.exercises.length === 0 ? (
          <p className="text-sm text-muted">No exercises suggested.</p>
        ) : (
          <ul className="space-y-2">
            {report.exercises.map((exercise, index) => (
              <li key={index} className="rounded-lg border border-border bg-surface p-3" data-testid="exercise">
                <p className="text-xs uppercase tracking-wide text-muted">{exercise.type.replace("_", " ")}</p>
                <p>{exercise.prompt}</p>
                <details className="mt-1 text-sm">
                  <summary className="cursor-pointer">Sample answer</summary>
                  <p className="mt-1">{exercise.sampleAnswer}</p>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="pronunciation-title" className="space-y-1">
        <h2 id="pronunciation-title" className="text-lg font-semibold">
          Pronunciation
        </h2>
        <p data-testid="pronunciation-status">
          <strong>Not evaluated.</strong>{" "}
          <span lang="es" className="text-sm text-muted">
            Un transcript no es evidencia fonética: la pronunciación se evalúa con audio en el laboratorio (hito M3).
          </span>
        </p>
      </section>
    </div>
  );
}
