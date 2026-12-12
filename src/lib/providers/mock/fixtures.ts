import type { Report } from "@/lib/contracts/report";
import type { TranscriptTurn } from "@/lib/providers/types";

/**
 * MOCK FIXTURES. Invented, non-personal sample data for local development and
 * tests only. Never display these as real results.
 */
export const MOCK_LABEL = "MOCK DATA — simulated, not a real AI result";

export const MOCK_TRANSCRIPT: TranscriptTurn[] = [
  { id: "9b0e7a52-0000-4000-8000-0000000000a1", role: "assistant", text: "What did you do last weekend?" },
  {
    id: "9b0e7a52-0000-4000-8000-0000000000a2",
    role: "user",
    text: "I go to the beach with my family and we eat fish in a small restaurant.",
  },
  { id: "9b0e7a52-0000-4000-8000-0000000000a3", role: "assistant", text: "That sounds lovely. How was the food?" },
  { id: "9b0e7a52-0000-4000-8000-0000000000a4", role: "user", text: "It was delicious, honestly the best I had in months." },
];

export const MOCK_REPORT: Report = {
  schemaVersion: 1,
  summaryEs: "[MOCK] Resumen simulado: conversación breve sobre el fin de semana.",
  corrections: [
    {
      turnId: "9b0e7a52-0000-4000-8000-0000000000a2",
      original: "I go to the beach",
      corrected: "I went to the beach",
      category: "grammar",
      patternKey: "past_simple_for_finished_events",
      explanationEs: "[MOCK] Para acciones terminadas en el pasado se usa el pasado simple.",
      c1Alternative: "I headed down to the beach",
      confidence: "high",
    },
  ],
  strengths: [
    {
      turnId: "9b0e7a52-0000-4000-8000-0000000000a4",
      explanationEs: "[MOCK] Uso natural de 'honestly' como marcador de opinión.",
    },
  ],
  chunks: [
    { expression: "head down to", meaningEs: "[MOCK] ir hacia (un lugar)", example: "We headed down to the coast early." },
  ],
  exercises: [
    {
      type: "rephrase",
      prompt: "Rephrase in the past: 'I go to the market on Saturday.'",
      sampleAnswer: "I went to the market on Saturday.",
      patternKey: "past_simple_for_finished_events",
    },
  ],
  pronunciation: { status: "not_assessed", assessmentIds: [] },
};
