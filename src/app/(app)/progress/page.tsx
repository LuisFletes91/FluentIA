export default function ProgressPage() {
  return (
    <section aria-labelledby="page-title" className="space-y-4">
      <h1 id="page-title" className="text-2xl font-bold">
        Progress
      </h1>
      <div className="rounded-lg border border-border bg-surface p-4" data-testid="progress-empty">
        <p className="font-semibold">No sessions yet.</p>
        <p className="mt-1 text-sm text-muted">
          Todavía no hay datos. Las métricas reales (minutos, sesiones, errores recurrentes) aparecerán cuando completes
          sesiones. FluentAI no calcula un porcentaje de C1 ni emite certificaciones.
        </p>
      </div>
    </section>
  );
}
