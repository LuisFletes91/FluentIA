import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getProfileRepository } from "@/lib/data/profile-repository";
import { buildDailyPlan } from "@/lib/learning/features";

export default async function HomePage() {
  const user = await requireUser();
  const profile = await getProfileRepository().get(user);
  const plan = buildDailyPlan(profile.dailyMinutes);

  return (
    <section aria-labelledby="page-title" className="space-y-6">
      <div>
        <h1 id="page-title" className="text-2xl font-bold">
          Today&apos;s plan
        </h1>
        <p className="text-muted">Daily target: {profile.dailyMinutes} minutes</p>
      </div>

      {plan.items.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-4" data-testid="plan-empty">
          <p className="font-semibold">No practice activities are available yet.</p>
          <p className="mt-1 text-sm text-muted">
            Aún no hay actividades disponibles. La conversación por voz llega en el hito M1. No mostramos puntajes ni
            progreso inventados.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {plan.items.map(({ activity, minutes }) => (
            <li key={activity.id}>
              <Link href={activity.href} className="block rounded-lg border border-border bg-surface p-4">
                {activity.label} · {minutes} min
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div>
        <h2 className="text-lg font-semibold">Coming next</h2>
        <ul className="mt-2 space-y-1 text-sm text-muted">
          {plan.unavailable.map((activity) => (
            <li key={activity.id}>
              {activity.label} ({activity.defaultMinutes} min by default) · {activity.milestone}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
