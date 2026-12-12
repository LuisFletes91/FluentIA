"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MOCK_LABEL } from "@/lib/providers/mock/fixtures";
import { mockScriptFor } from "@/lib/providers/mock/scripts";
import { createMockVoiceClient } from "@/lib/voice/mock-client";
import { createRealtimeVoiceClient } from "@/lib/voice/realtime-client";
import type { FinalTurn, VoiceClient } from "@/lib/voice/types";

export type SessionPhase =
  | "idle"
  | "requesting_permission"
  | "connecting"
  | "active"
  | "ending"
  | "analyzing"
  | "completed"
  | "recoverable_error";

type ErrorKind = "mic_denied" | "connection" | "limit" | "analysis" | "generic";
type DisplayTurn = { eventId: string; role: "user" | "assistant"; text: string };
type FinishReason = "user" | "timeout" | "connection_lost";
type ApiError = { code?: string; message?: string; retryable?: boolean };

type Props = {
  sessionId: string;
  scenarioSlug: string;
  scenarioTitle: string;
  durationLimitMinutes: number;
  mock: boolean;
  /** Mock only: deny the microphone on the first attempt. */
  mockMicDenied?: boolean;
  /** Mock only: drop the connection after N turns. */
  mockDropAfter?: number;
};

const PHASE_LABEL: Record<SessionPhase, string> = {
  idle: "Ready",
  requesting_permission: "Waiting for microphone permission",
  connecting: "Connecting",
  active: "Live",
  ending: "Ending session",
  analyzing: "Analyzing your conversation",
  completed: "Report ready",
  recoverable_error: "Needs attention",
};

function formatClock(totalSeconds: number) {
  const s = Math.max(0, totalSeconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

async function readError(response: Response): Promise<ApiError> {
  try {
    return (await response.json()) as ApiError;
  } catch {
    return {};
  }
}

export function ConversationSession({
  sessionId,
  scenarioSlug,
  scenarioTitle,
  durationLimitMinutes,
  mock,
  mockMicDenied = false,
  mockDropAfter,
}: Props) {
  const router = useRouter();
  const [phase, setPhase] = useState<SessionPhase>("idle");
  const [error, setError] = useState<{ kind: ErrorKind; message: string } | null>(null);
  const [turns, setTurns] = useState<DisplayTurn[]>([]);
  const [partial, setPartial] = useState<{ role: "user" | "assistant"; text: string } | null>(null);
  const [muted, setMuted] = useState(false);
  const [micStatus, setMicStatus] = useState<"off" | "requesting" | "on" | "denied">("off");
  const [secondsLeft, setSecondsLeft] = useState(durationLimitMinutes * 60);
  const [transcriptNote, setTranscriptNote] = useState(false);

  const audioRef = useRef<HTMLAudioElement>(null);
  const clientRef = useRef<VoiceClient | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const activeSinceRef = useRef<number | null>(null);
  const incompleteRef = useRef(false);
  const seenRef = useRef(new Set<string>());
  const deniedOnceRef = useRef(false);
  const phaseRef = useRef<SessionPhase>("idle");
  const finishingRef = useRef(false);
  const distinctTurnsRef = useRef(0);

  const go = useCallback((next: SessionPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const releaseMedia = useCallback(() => {
    clientRef.current?.stop();
    clientRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => releaseMedia, [releaseMedia]);

  const fail = useCallback(
    (kind: ErrorKind, message: string) => {
      setError({ kind, message });
      go("recoverable_error");
    },
    [go],
  );

  /** Persists a final turn. Sequential so order is kept; retried so a blip does not lose text. */
  const persistTurn = useCallback(
    (turn: FinalTurn) => {
      queueRef.current = queueRef.current.then(async () => {
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const response = await fetch(`/api/sessions/${sessionId}/turns`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(turn),
            });
            if (response.ok) return;
            const body = await readError(response);
            if (response.status === 409 || response.status === 404 || response.status === 400) {
              incompleteRef.current = true;
              if (body.code === "session_time_limit") fail("limit", "The session time limit was reached. End the session to see your report.");
              return;
            }
          } catch {
            // network blip: retry below
          }
          await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
        }
        incompleteRef.current = true;
      });
    },
    [fail, sessionId],
  );

  const handlers = useMemo(
    () => ({
      onFinalTurn(turn: FinalTurn) {
        setPartial(null);
        // Always POST: the server dedupes by eventId (reconnects replay safely).
        persistTurn(turn);
        if (seenRef.current.has(turn.eventId)) return;
        seenRef.current.add(turn.eventId);
        distinctTurnsRef.current += 1;
        setTurns((current) => [...current, { eventId: turn.eventId, role: turn.role, text: turn.text }]);
      },
      onPartial(role: "user" | "assistant", _itemId: string, text: string) {
        setPartial({ role, text });
      },
      onTranscriptionFailed() {
        incompleteRef.current = true;
        setTranscriptNote(true);
      },
      onConnectionLost() {
        if (phaseRef.current !== "active" && phaseRef.current !== "connecting") return;
        incompleteRef.current = true;
        releaseMedia();
        setMicStatus("off");
        setPartial(null);
        fail("connection", "Connection lost. You can reconnect, or end the session and analyze what was captured.");
      },
      onError(message: string) {
        if (phaseRef.current !== "active" && phaseRef.current !== "connecting") return;
        incompleteRef.current = true;
        releaseMedia();
        setMicStatus("off");
        fail("connection", `The voice service reported a problem: ${message}`);
      },
    }),
    [fail, persistTurn, releaseMedia],
  );

  const begin = useCallback(async () => {
    setError(null);
    go("requesting_permission");

    let stream: MediaStream | null = null;
    if (mock) {
      // Mock mode never touches the microphone. A query flag can simulate denial (first attempt only).
      if (mockMicDenied && !deniedOnceRef.current) {
        deniedOnceRef.current = true;
        setMicStatus("denied");
        fail("mic_denied", "Microphone access was denied. Allow the microphone in your browser settings, then try again.");
        return;
      }
      setMicStatus("off");
    } else {
      setMicStatus("requesting");
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicStatus("denied");
        fail("mic_denied", "This browser cannot access the microphone. Voice needs a secure (HTTPS) connection and a supported browser.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (caught) {
        setMicStatus("denied");
        const name = caught instanceof DOMException ? caught.name : "";
        fail(
          "mic_denied",
          name === "NotFoundError"
            ? "No microphone was found. Connect one and try again."
            : "Microphone access was denied. Allow the microphone in your browser settings, then try again.",
        );
        return;
      }
      streamRef.current = stream;
      setMicStatus("on");
    }

    go("connecting");
    try {
      const response = await fetch(`/api/sessions/${sessionId}/realtime`, { method: "POST" });
      if (!response.ok) {
        const body = await readError(response);
        releaseMedia();
        setMicStatus("off");
        if (body.code === "session_time_limit") fail("limit", body.message ?? "The session time limit was reached.");
        else fail("generic", body.message ?? "Could not start the voice connection.");
        return;
      }
      const config = (await response.json()) as { mode: "mock" | "live"; clientSecret?: string };

      let client: VoiceClient;
      if (config.mode === "mock") {
        client = createMockVoiceClient({
          sessionId,
          script: mockScriptFor(scenarioSlug),
          handlers,
          dropAfterTurns: mockDropAfter !== undefined && distinctTurnsRef.current === 0 ? mockDropAfter : undefined,
        });
      } else {
        if (!stream || !config.clientSecret || !audioRef.current) throw new Error("Missing live voice prerequisites.");
        client = createRealtimeVoiceClient({ clientSecret: config.clientSecret, stream, audioElement: audioRef.current, handlers });
      }
      clientRef.current = client;
      await client.start();
      client.setMuted(muted);
      activeSinceRef.current ??= Date.now();
      go("active");
    } catch {
      releaseMedia();
      setMicStatus("off");
      fail("connection", "Could not connect to the voice service. Check your connection and try again.");
    }
  }, [fail, go, handlers, mock, mockDropAfter, mockMicDenied, muted, releaseMedia, scenarioSlug, sessionId]);

  const analyze = useCallback(
    async (path: "finish" | "analyze", reason: FinishReason = "user") => {
      go("analyzing");
      setError(null);
      try {
        const response = await fetch(`/api/sessions/${sessionId}/${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: path === "finish" ? JSON.stringify({ transcriptComplete: !incompleteRef.current && reason === "user", reason }) : undefined,
        });
        if (!response.ok) {
          const body = await readError(response);
          fail("analysis", body.message ?? "The analysis failed. You can try again.");
          return;
        }
        go("completed");
        router.push(`/sessions/${sessionId}`);
      } catch {
        fail("analysis", "Could not reach the server. You can try again.");
      }
    },
    [fail, go, router, sessionId],
  );

  const end = useCallback(
    async (reason: FinishReason) => {
      if (finishingRef.current) return;
      finishingRef.current = true;
      go("ending");
      releaseMedia();
      setMicStatus("off");
      setPartial(null);
      // Let queued final turns reach the server before analysis (bounded wait).
      await Promise.race([queueRef.current, new Promise((resolve) => setTimeout(resolve, 5000))]);
      await analyze("finish", reason);
      finishingRef.current = false;
    },
    [analyze, go, releaseMedia],
  );

  // Visible countdown. The server enforces the limit independently.
  useEffect(() => {
    if (phase !== "active") return;
    const timer = setInterval(() => {
      const since = activeSinceRef.current ?? Date.now();
      const left = durationLimitMinutes * 60 - Math.floor((Date.now() - since) / 1000);
      setSecondsLeft(left);
      if (left <= 0) void end("timeout");
    }, 1000);
    return () => clearInterval(timer);
  }, [durationLimitMinutes, end, phase]);

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    clientRef.current?.setMuted(next);
  }

  const micLabel =
    mock && phase === "active"
      ? muted
        ? "muted (simulated)"
        : "not used (mock)"
      : micStatus === "on"
        ? muted
          ? "muted"
          : "on"
        : micStatus === "requesting"
          ? "waiting for permission"
          : micStatus === "denied"
            ? "blocked"
            : "off";
  const showEnd = phase === "connecting" || phase === "active";

  return (
    <section aria-labelledby="session-title" className="space-y-4 pb-24" data-testid="conversation-session">
      <div>
        <h1 id="session-title" className="text-2xl font-bold">
          {scenarioTitle}
        </h1>
        <p className="text-sm text-muted">Conversation · session limit {durationLimitMinutes} min</p>
      </div>

      {mock && (
        <p data-testid="mock-voice-label" className="rounded-md bg-amber-100 p-3 text-sm font-semibold text-black">
          {MOCK_LABEL}. Scripted tutor and learner turns; no microphone is used.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-lg border border-border bg-surface p-3 text-sm">
        <p role="status" aria-live="polite" data-testid="session-phase" data-phase={phase}>
          <span className="text-muted">Status: </span>
          <strong>{PHASE_LABEL[phase]}</strong>
        </p>
        <p data-testid="mic-status">
          <span className="text-muted">Microphone: </span>
          <strong>{micLabel}</strong>
        </p>
        <p data-testid="session-timer">
          <span className="text-muted">Time left: </span>
          <strong>{formatClock(secondsLeft)}</strong>
        </p>
      </div>

      <audio ref={audioRef} autoPlay />

      {phase === "idle" && (
        <div className="space-y-2">
          <p className="text-muted">
            The tutor speaks English and you answer by voice. You will see live captions and a transcript. Spanish feedback comes after you end the session.
          </p>
          <button
            type="button"
            onClick={() => void begin()}
            className="min-h-11 rounded-md bg-accent px-4 py-2 font-semibold text-accent-contrast"
          >
            {mock ? "Start mock conversation" : "Allow microphone and start"}
          </button>
        </div>
      )}

      {phase === "recoverable_error" && error && (
        <div role="alert" className="space-y-3 rounded-lg border border-red-500 bg-surface p-4" data-testid="session-error" data-kind={error.kind}>
          <p className="font-semibold">{error.message}</p>
          <div className="flex flex-wrap gap-2">
            {(error.kind === "mic_denied" || error.kind === "generic") && (
              <button type="button" onClick={() => void begin()} className="min-h-11 rounded-md bg-accent px-4 py-2 font-semibold text-accent-contrast">
                Try again
              </button>
            )}
            {error.kind === "connection" && (
              <>
                <button type="button" onClick={() => void begin()} className="min-h-11 rounded-md bg-accent px-4 py-2 font-semibold text-accent-contrast">
                  Reconnect
                </button>
                <button type="button" onClick={() => void end("connection_lost")} className="min-h-11 rounded-md border border-border px-4 py-2 font-semibold">
                  End and analyze what we have
                </button>
              </>
            )}
            {error.kind === "limit" && (
              <button type="button" onClick={() => void end("timeout")} className="min-h-11 rounded-md bg-accent px-4 py-2 font-semibold text-accent-contrast">
                End and see report
              </button>
            )}
            {error.kind === "analysis" && (
              <>
                <button type="button" onClick={() => void analyze("analyze")} className="min-h-11 rounded-md bg-accent px-4 py-2 font-semibold text-accent-contrast">
                  Retry analysis
                </button>
                <Link href={`/sessions/${sessionId}`} className="inline-flex min-h-11 items-center rounded-md border border-border px-4 py-2 font-semibold">
                  View transcript
                </Link>
              </>
            )}
          </div>
        </div>
      )}

      {(phase === "ending" || phase === "analyzing") && (
        <p className="text-muted" data-testid="analyzing-note">
          {phase === "ending" ? "Closing the connection…" : "Analyzing your conversation. This can take up to a minute."}
        </p>
      )}

      {transcriptNote && (
        <p className="text-sm text-muted" role="status">
          Part of your speech could not be transcribed, so this transcript will be marked incomplete.
        </p>
      )}

      <div className="space-y-2">
        <h2 className="text-lg font-semibold">Captions</h2>
        <ol
          role="log"
          aria-live="polite"
          aria-label="Conversation transcript"
          data-testid="captions"
          className="min-h-24 space-y-2 rounded-lg border border-border bg-surface p-3"
        >
          {turns.length === 0 && <li className="text-sm text-muted">Captions appear here once the conversation starts.</li>}
          {turns.map((turn) => (
            <li key={turn.eventId} data-testid="caption-turn" data-role={turn.role}>
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">{turn.role === "user" ? "You" : "Tutor"}</span>
              <p>{turn.text}</p>
            </li>
          ))}
        </ol>
        {partial && (
          <p className="text-sm italic text-muted" data-testid="partial-caption">
            Live caption (not saved) · {partial.role === "user" ? "You" : "Tutor"}: {partial.text}…
          </p>
        )}
      </div>

      {showEnd && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background p-3" data-testid="session-controls">
          <div className="mx-auto flex max-w-5xl gap-3">
            <button
              type="button"
              onClick={toggleMute}
              aria-pressed={muted}
              disabled={phase !== "active"}
              className="min-h-11 flex-1 rounded-md border border-border px-4 py-2 font-semibold disabled:opacity-50 sm:flex-none"
            >
              {muted ? "Unmute" : "Mute"}
            </button>
            <button
              type="button"
              onClick={() => void end("user")}
              className="min-h-11 flex-1 rounded-md bg-red-700 px-4 py-2 font-semibold text-white sm:flex-none"
            >
              End session
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
