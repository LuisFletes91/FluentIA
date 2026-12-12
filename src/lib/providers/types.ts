import type { Report } from "@/lib/contracts/report";

/**
 * Provider interfaces. Every AI/speech vendor sits behind one of these so the
 * app can run on mock fixtures locally and in tests. Results carry `source`
 * so the UI can label simulated data and never present it as real.
 */
export type ProviderSource = "mock" | "live";

export type TranscriptTurn = { id: string; role: "user" | "assistant"; text: string };

export type RealtimeClientSecret = {
  source: ProviderSource;
  value: string;
  expiresAt: string;
  model: string;
};

export interface RealtimeProvider {
  readonly source: ProviderSource;
  /** userId is only used to derive a hashed safety identifier for the provider. */
  createClientSecret(input: { sessionId: string; instructions: string; userId?: string }): Promise<RealtimeClientSecret>;
}

export type AnalysisResult = {
  source: ProviderSource;
  report: Report;
  promptVersion: string;
  model: string;
};

export interface AnalysisProvider {
  readonly source: ProviderSource;
  analyzeTranscript(input: { sessionId: string; turns: TranscriptTurn[]; signal?: AbortSignal }): Promise<AnalysisResult>;
}

/** Pronunciation must come from acoustic evidence; mock mode returns not_evaluated. */
export type PronunciationResult =
  | { source: ProviderSource; status: "not_evaluated"; reason: string }
  | { source: "live"; status: "evaluated"; metrics: Record<string, unknown> };

export interface PronunciationProvider {
  readonly source: ProviderSource;
  assess(input: { referenceText: string; locale: string; audio: Blob }): Promise<PronunciationResult>;
}

export type SpeechSynthesisResult =
  | { source: ProviderSource; status: "unavailable"; reason: string }
  | { source: "live"; status: "ok"; audio: ArrayBuffer; mimeType: string };

export interface SpeechSynthesisProvider {
  readonly source: ProviderSource;
  synthesize(input: { text: string; voice: string; speechRate: number }): Promise<SpeechSynthesisResult>;
}

export type Providers = {
  realtime: RealtimeProvider;
  analysis: AnalysisProvider;
  pronunciation: PronunciationProvider;
  speech: SpeechSynthesisProvider;
};

export class ProviderError extends Error {
  constructor(
    readonly code:
      | "provider_not_configured"
      | "paid_calls_not_authorized"
      | "not_implemented"
      | "upstream_error"
      | "invalid_output"
      | "timeout",
    message: string,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}
