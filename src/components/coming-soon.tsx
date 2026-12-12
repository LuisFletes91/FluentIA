export function ComingSoon({ title, milestone, description }: { title: string; milestone: string; description: string }) {
  return (
    <section aria-labelledby="page-title" className="space-y-4">
      <h1 id="page-title" className="text-2xl font-bold">
        {title}
      </h1>
      <div className="rounded-lg border border-border bg-surface p-4">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">Not available yet · {milestone}</p>
        <p className="mt-2 text-muted">{description}</p>
      </div>
    </section>
  );
}
