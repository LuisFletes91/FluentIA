"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type TranscriptTurnView = { id: string; role: "user" | "assistant"; text: string; flaggedIncorrect: boolean };

export function TranscriptList({ sessionId, turns }: { sessionId: string; turns: TranscriptTurnView[] }) {
  const router = useRouter();
  const [flags, setFlags] = useState<Record<string, boolean>>(() => Object.fromEntries(turns.map((t) => [t.id, t.flaggedIncorrect])));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle(turn: TranscriptTurnView) {
    const next = !flags[turn.id];
    setBusy(turn.id);
    setError(null);
    try {
      const response = await fetch(`/api/sessions/${sessionId}/turns/${turn.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flaggedIncorrect: next }),
      });
      if (!response.ok) {
        setError("Could not update this turn. Try again.");
        return;
      }
      setFlags((current) => ({ ...current, [turn.id]: next }));
      router.refresh();
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(null);
    }
  }

  if (turns.length === 0) {
    return (
      <p className="text-sm text-muted" data-testid="transcript-empty">
        No turns were saved for this session.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <ol className="space-y-2" data-testid="transcript">
        {turns.map((turn) => {
          const flagged = flags[turn.id] ?? false;
          return (
            <li key={turn.id} className="rounded-lg border border-border bg-surface p-3" data-testid="transcript-turn" data-flagged={flagged}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted">{turn.role === "user" ? "You" : "Tutor"}</span>
                {turn.role === "user" && (
                  <button
                    type="button"
                    onClick={() => void toggle(turn)}
                    disabled={busy === turn.id}
                    aria-pressed={flagged}
                    className="min-h-11 rounded-md border border-border px-3 py-1 text-sm disabled:opacity-50"
                  >
                    {flagged ? "Unflag transcript error" : "Flag as wrong transcript"}
                  </button>
                )}
              </div>
              <p className={flagged ? "mt-1 line-through decoration-red-500" : "mt-1"}>{turn.text}</p>
              {flagged && <p className="mt-1 text-xs text-muted">Marked as incorrectly transcribed: excluded from analysis.</p>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
