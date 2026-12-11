import { reportSchema } from "@/lib/contracts/report";
import type {
  AnalysisProvider,
  PronunciationProvider,
  Providers,
  RealtimeProvider,
  SpeechSynthesisProvider,
} from "@/lib/providers/types";
import { MOCK_REPORT } from "@/lib/providers/mock/fixtures";

export const MOCK_MODEL = "mock-model";
export const MOCK_PROMPT_VERSION = "mock-v1";

const realtime: RealtimeProvider = {
  source: "mock",
  async createClientSecret({ sessionId }) {
    return {
      source: "mock",
      value: `mock_secret_${sessionId}`,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      model: MOCK_MODEL,
    };
  },
};

const analysis: AnalysisProvider = {
  source: "mock",
  async analyzeTranscript() {
    // Validate even fixtures: the same gate real provider output goes through.
    const report = reportSchema.parse(MOCK_REPORT);
    return { source: "mock", report, promptVersion: MOCK_PROMPT_VERSION, model: MOCK_MODEL };
  },
};

const pronunciation: PronunciationProvider = {
  source: "mock",
  async assess() {
    return { source: "mock", status: "not_evaluated", reason: "Mock mode has no acoustic assessment." };
  },
};

const speech: SpeechSynthesisProvider = {
  source: "mock",
  async synthesize() {
    return { source: "mock", status: "unavailable", reason: "Mock mode has no speech synthesis." };
  },
};

export function createMockProviders(): Providers {
  return { realtime, analysis, pronunciation, speech };
}
