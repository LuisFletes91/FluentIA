import { TUTOR_OPENING_INSTRUCTIONS } from "@/lib/ai/prompts";
import { parseRealtimeEvent } from "@/lib/voice/events";
import type { VoiceClient, VoiceClientHandlers } from "@/lib/voice/types";

/**
 * LIVE voice client: OpenAI Realtime GA over WebRTC using the ephemeral client
 * secret issued by POST /api/sessions/:id/realtime. The long-lived API key
 * never reaches the browser. Needs manual smoke testing with real credentials
 * (README: "Live audio smoke test").
 */
export const REALTIME_CALLS_URL = "https://api.openai.com/v1/realtime/calls";
const DISCONNECT_GRACE_MS = 4000;

export function createRealtimeVoiceClient(options: {
  clientSecret: string;
  stream: MediaStream;
  audioElement: HTMLAudioElement;
  handlers: VoiceClientHandlers;
}): VoiceClient {
  const { clientSecret, stream, audioElement, handlers } = options;
  const partials = new Map<string, string>();
  let pc: RTCPeerConnection | null = null;
  let dc: RTCDataChannel | null = null;
  let stopped = false;
  let lostReported = false;
  let disconnectTimer: ReturnType<typeof setTimeout> | undefined;

  const reportLost = () => {
    if (stopped || lostReported) return;
    lostReported = true;
    handlers.onConnectionLost();
  };

  function onMessage(data: unknown) {
    const event = parseRealtimeEvent(data);
    if (!event) return;
    switch (event.kind) {
      case "final_turn":
        partials.clear();
        handlers.onFinalTurn({ eventId: event.eventId, role: event.role, text: event.text });
        break;
      case "partial": {
        const text = (partials.get(event.itemId) ?? "") + event.delta;
        partials.set(event.itemId, text);
        handlers.onPartial(event.role, event.itemId, text);
        break;
      }
      case "transcription_failed":
        handlers.onTranscriptionFailed();
        break;
      case "error":
        handlers.onError(event.message);
        break;
    }
  }

  return {
    async start() {
      pc = new RTCPeerConnection();
      pc.ontrack = (event) => {
        audioElement.srcObject = event.streams[0] ?? null;
        void audioElement.play().catch(() => undefined);
      };
      const track = stream.getAudioTracks()[0];
      if (!track) throw new Error("No microphone track available.");
      pc.addTrack(track, stream);

      dc = pc.createDataChannel("oai-events");
      dc.onmessage = (event) => onMessage(event.data);
      dc.onopen = () => dc?.send(JSON.stringify({ type: "response.create", response: { instructions: TUTOR_OPENING_INSTRUCTIONS } }));
      dc.onclose = reportLost;

      pc.onconnectionstatechange = () => {
        const state = pc?.connectionState;
        clearTimeout(disconnectTimer);
        if (state === "failed") reportLost();
        else if (state === "disconnected") disconnectTimer = setTimeout(reportLost, DISCONNECT_GRACE_MS);
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const response = await fetch(REALTIME_CALLS_URL, {
        method: "POST",
        body: offer.sdp,
        headers: { Authorization: `Bearer ${clientSecret}`, "Content-Type": "application/sdp" },
      });
      if (!response.ok) throw new Error(`Voice provider rejected the connection (HTTP ${response.status}).`);
      await pc.setRemoteDescription({ type: "answer", sdp: await response.text() });
    },
    setMuted(muted) {
      stream.getAudioTracks().forEach((track) => {
        track.enabled = !muted;
      });
    },
    stop() {
      stopped = true;
      clearTimeout(disconnectTimer);
      try {
        dc?.close();
      } catch {
        // already closed
      }
      pc?.getSenders().forEach((sender) => sender.track?.stop());
      pc?.close();
      stream.getTracks().forEach((track) => track.stop());
      audioElement.srcObject = null;
    },
  };
}
