/** Browser-side voice client abstraction: a mock (scripted) and a live (OpenAI Realtime WebRTC) implementation. */
export type FinalTurn = {
  eventId: string;
  role: "user" | "assistant";
  text: string;
  startMs?: number;
  endMs?: number;
};

export type VoiceClientHandlers = {
  onFinalTurn(turn: FinalTurn): void;
  /** Live caption of a turn in progress. Never persisted. */
  onPartial(role: "user" | "assistant", itemId: string, text: string): void;
  onTranscriptionFailed(): void;
  onConnectionLost(): void;
  onError(message: string): void;
};

export interface VoiceClient {
  start(): Promise<void>;
  setMuted(muted: boolean): void;
  /** Closes the peer connection, data channel, tracks and timers. Safe to call twice. */
  stop(): void;
}
