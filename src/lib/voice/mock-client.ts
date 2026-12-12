import type { MockScriptTurn } from "@/lib/providers/mock/scripts";
import type { VoiceClient, VoiceClientHandlers } from "@/lib/voice/types";

/**
 * MOCK VOICE CLIENT: no microphone, no network audio, no AI. It replays a
 * scripted conversation through the same handlers the live client uses, so the
 * real /turns endpoint, dedupe and finish/analyze are exercised end to end.
 * The first learner turn is deliberately emitted twice (same eventId) to
 * exercise server-side dedupe.
 */
export function createMockVoiceClient(options: {
  sessionId: string;
  script: readonly MockScriptTurn[];
  handlers: VoiceClientHandlers;
  /** Simulate a dropped connection after this many distinct final turns. */
  dropAfterTurns?: number;
  stepMs?: number;
}): VoiceClient {
  const { sessionId, script, handlers, dropAfterTurns } = options;
  const stepMs = options.stepMs ?? 150;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let stopped = false;
  let started = false;

  const later = (fn: () => void, ms: number) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!stopped) fn();
    }, ms);
    timers.add(timer);
  };

  function playTurn(index: number, offsetMs: number) {
    if (index >= script.length) return;
    const turn = script[index]!;
    const itemId = `mock-${sessionId}-${index}`;
    const words = turn.text.split(" ");
    let at = offsetMs;
    for (let i = 3; i < words.length + 3; i += 3) {
      const upTo = Math.min(i, words.length);
      at += stepMs;
      later(() => handlers.onPartial(turn.role, itemId, words.slice(0, upTo).join(" ")), at);
    }
    at += stepMs;
    later(() => {
      handlers.onFinalTurn({ eventId: `${itemId}:0`, role: turn.role, text: turn.text, startMs: index * 5000, endMs: index * 5000 + 4000 });
      if (index === 1) handlers.onFinalTurn({ eventId: `${itemId}:0`, role: turn.role, text: turn.text });
      if (dropAfterTurns !== undefined && index + 1 === dropAfterTurns) {
        handlers.onConnectionLost();
        return;
      }
      playTurn(index + 1, 0);
    }, at);
  }

  return {
    async start() {
      if (started) return;
      started = true;
      // After a simulated reconnect the script restarts: repeated eventIds are deduped by the server.
      playTurn(0, 200);
    },
    setMuted() {
      // Nothing to mute: the mock has no microphone.
    },
    stop() {
      stopped = true;
      timers.forEach(clearTimeout);
      timers.clear();
    },
  };
}
