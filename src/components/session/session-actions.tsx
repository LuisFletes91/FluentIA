"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Retry for a failed/stuck analysis, or finishing a session that was never closed. */
export function SessionActions({ sessionId, kind }: { sessionId: string; kind: "retry_analysis" | "finish" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/sessions/${sessionId}/${kind === "finish" ? "finish" : "analyze"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: kind === "finish" ? JSON.stringify({ transcriptComplete: false, reason: "connection_lost" }) : undefined,
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string };
        setMessage(body.message ?? "The analysis failed. Try again.");
      }
      router.refresh();
    } catch {
      setMessage("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => void run()}
        disabled={busy}
        className="min-h-11 rounded-md bg-accent px-4 py-2 font-semibold text-accent-contrast disabled:opacity-50"
      >
        {busy ? "Working…" : kind === "finish" ? "Finish and analyze" : "Retry analysis"}
      </button>
      {message && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {message}
        </p>
      )}
    </div>
  );
}
