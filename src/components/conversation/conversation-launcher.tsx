"use client";

import { useState } from "react";
import { ConversationSession } from "@/components/conversation/conversation-session";

export type LauncherScenario = { id: string; slug: string; title: string; mode: string; difficulty: number; instructions: string };

type Started = { id: string; durationLimitMinutes: number; scenario: LauncherScenario };

export function ConversationLauncher({
  scenarios,
  mock,
  mockMicDenied,
  mockDropAfter,
}: {
  scenarios: LauncherScenario[];
  mock: boolean;
  mockMicDenied: boolean;
  mockDropAfter?: number;
}) {
  const [started, setStarted] = useState<Started | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start(scenario: LauncherScenario) {
    setPending(scenario.id);
    setError(null);
    try {
      const response = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenarioId: scenario.id, mode: "conversation" }),
      });
      const body = (await response.json().catch(() => ({}))) as { id?: string; durationLimitMinutes?: number; message?: string };
      if (!response.ok || !body.id || !body.durationLimitMinutes) {
        setError(body.message ?? "Could not create the session. Try again.");
        return;
      }
      setStarted({ id: body.id, durationLimitMinutes: body.durationLimitMinutes, scenario });
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setPending(null);
    }
  }

  if (started) {
    return (
      <ConversationSession
        sessionId={started.id}
        scenarioSlug={started.scenario.slug}
        scenarioTitle={started.scenario.title}
        durationLimitMinutes={started.durationLimitMinutes}
        mock={mock}
        mockMicDenied={mockMicDenied}
        mockDropAfter={mockDropAfter}
      />
    );
  }

  return (
    <section aria-labelledby="page-title" className="space-y-4">
      <div>
        <h1 id="page-title" className="text-2xl font-bold">
          Conversation
        </h1>
        <p className="text-muted">Pick a scenario and talk with your English tutor. Casual topics come first; business topics get harder.</p>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-red-500 p-3 text-sm" data-testid="start-error">
          {error}
        </p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2" aria-label="Scenarios">
        {scenarios.map((scenario) => (
          <li key={scenario.id} className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-surface p-4" data-testid="scenario-card">
            <div>
              <h2 className="font-semibold">{scenario.title}</h2>
              <p className="text-xs text-muted">
                {scenario.mode} · difficulty {scenario.difficulty}
              </p>
              <p className="mt-1 text-sm text-muted">{scenario.instructions}</p>
            </div>
            <button
              type="button"
              onClick={() => void start(scenario)}
              disabled={pending !== null}
              aria-label={`Start ${scenario.title}`}
              className="min-h-11 rounded-md bg-accent px-4 py-2 font-semibold text-accent-contrast disabled:opacity-50"
            >
              {pending === scenario.id ? "Starting…" : "Start"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
