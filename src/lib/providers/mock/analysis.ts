import { reportSchema, type Report } from "@/lib/contracts/report";
import type { TranscriptTurn } from "@/lib/providers/types";

/**
 * MOCK ANALYSIS. A tiny rule table instead of an AI: it only finds the planted
 * errors of the mock voice scripts, and always cites REAL turn ids with an
 * `original` copied from that turn. Everything is labelled [MOCK].
 */
type Rule = {
  pattern: RegExp;
  corrected: (match: string) => string;
  category: Report["corrections"][number]["category"];
  patternKey: string;
  explanationEs: string;
  c1Alternative: string | null;
};

const RULES: Rule[] = [
  {
    pattern: /\bI go to the beach\b/i,
    corrected: () => "I went to the beach",
    category: "grammar",
    patternKey: "past_simple_for_finished_events",
    explanationEs: "[MOCK] Para acciones terminadas en el pasado se usa el pasado simple.",
    c1Alternative: "I headed down to the beach",
  },
  {
    pattern: /\bI go to a mountain town\b/i,
    corrected: () => "I went to a mountain town",
    category: "grammar",
    patternKey: "past_simple_for_finished_events",
    explanationEs: "[MOCK] El viaje ya terminó: usa el pasado simple (went).",
    c1Alternative: "I escaped to a mountain town",
  },
  {
    pattern: /\bYesterday I eat\b/i,
    corrected: () => "Yesterday I ate",
    category: "grammar",
    patternKey: "past_simple_for_finished_events",
    explanationEs: "[MOCK] Con 'yesterday' se usa el pasado simple (ate).",
    c1Alternative: null,
  },
  {
    pattern: /\bI play guitar since three years\b/i,
    corrected: () => "I have played guitar for three years",
    category: "grammar",
    patternKey: "present_perfect_with_duration",
    explanationEs: "[MOCK] Para una duración que llega hasta hoy se usa el presente perfecto con 'for'.",
    c1Alternative: "I've been playing guitar for three years now",
  },
  {
    pattern: /\bat the fifteenth\b/i,
    corrected: () => "on the fifteenth",
    category: "preposition",
    patternKey: "preposition_on_dates",
    explanationEs: "[MOCK] Con fechas se usa la preposición 'on'.",
    c1Alternative: null,
  },
  {
    pattern: /\bbecause the new product launch\b/i,
    corrected: () => "because of the new product launch",
    category: "grammar",
    patternKey: "because_of_noun_phrase",
    explanationEs: "[MOCK] Antes de un sustantivo se usa 'because of', no 'because'.",
    c1Alternative: "largely thanks to the new product launch",
  },
];

export function buildMockReport(turns: readonly TranscriptTurn[]): Report {
  const userTurns = turns.filter((turn) => turn.role === "user");
  const corrections: Report["corrections"] = [];
  for (const turn of userTurns) {
    for (const rule of RULES) {
      const match = rule.pattern.exec(turn.text);
      if (!match || corrections.length >= 5) continue;
      corrections.push({
        turnId: turn.id,
        original: match[0],
        corrected: rule.corrected(match[0]),
        category: rule.category,
        patternKey: rule.patternKey,
        explanationEs: rule.explanationEs,
        c1Alternative: rule.c1Alternative,
        confidence: "high",
      });
    }
  }

  const flaggedIds = new Set(corrections.map((c) => c.turnId));
  const strengthTurn = [...userTurns].reverse().find((turn) => !flaggedIds.has(turn.id) && turn.text.split(/\s+/).length >= 6);

  const report: Report = {
    schemaVersion: 1,
    summaryEs: `[MOCK] Resumen simulado: ${userTurns.length} turnos del estudiante analizados con reglas de prueba, no con IA real.`,
    corrections,
    strengths: strengthTurn
      ? [{ turnId: strengthTurn.id, explanationEs: "[MOCK] Frase completa y clara, con buen ritmo de conversación." }]
      : [],
    chunks:
      userTurns.length === 0
        ? []
        : [
            { expression: "head down to", meaningEs: "[MOCK] ir hacia (un lugar)", example: "We headed down to the coast early." },
            { expression: "honestly", meaningEs: "[MOCK] sinceramente (marcador de opinión)", example: "Honestly, it was better than I expected." },
            { expression: "worth the effort", meaningEs: "[MOCK] que vale la pena", example: "The early start was worth the effort." },
          ],
    exercises: corrections[0]
      ? [
          {
            type: "rephrase",
            prompt: `Rephrase correctly: "${corrections[0].original}"`,
            sampleAnswer: corrections[0].corrected,
            patternKey: corrections[0].patternKey,
          },
        ]
      : [],
    pronunciation: { status: "not_assessed", assessmentIds: [] },
  };
  // Same gate real provider output goes through.
  return reportSchema.parse(report);
}
