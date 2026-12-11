import { ComingSoon } from "@/components/coming-soon";
import { SCENARIOS } from "@/lib/learning/scenarios";

export default function ConversationPage() {
  return (
    <div className="space-y-6">
      <ComingSoon
        title="Conversation"
        milestone="M1"
        description="Live voice conversation with a tutor, transcript and structured feedback arrive in M1."
      />
      <section aria-labelledby="scenarios-title">
        <h2 id="scenarios-title" className="text-lg font-semibold">
          Scenarios
        </h2>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {SCENARIOS.map((scenario) => (
            <li key={scenario.id} className="rounded-md border border-border bg-surface p-3">
              <span className="font-medium">{scenario.title}</span>
              <span className="block text-xs text-muted">
                {scenario.mode} · difficulty {scenario.difficulty}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
