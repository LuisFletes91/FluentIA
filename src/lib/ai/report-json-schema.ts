/**
 * JSON Schema sent to the Responses API (strict structured output). Written by
 * hand: strict mode only supports a subset of JSON Schema (every property
 * required, additionalProperties false, no length/format keywords), so limits
 * such as "max 5 corrections" are stated in the prompt and enforced afterwards
 * by reportSchema (Zod) and verifyReport.
 *
 * The model does not produce schemaVersion or pronunciation: the server sets
 * them, because a transcript is not acoustic evidence.
 */
const str = { type: "string" } as const;

export const REPORT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summaryEs", "corrections", "strengths", "chunks", "exercises"],
  properties: {
    summaryEs: str,
    corrections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["turnId", "original", "corrected", "category", "patternKey", "explanationEs", "c1Alternative", "confidence"],
        properties: {
          turnId: str,
          original: str,
          corrected: str,
          category: { type: "string", enum: ["grammar", "vocabulary", "word_order", "preposition", "other"] },
          patternKey: str,
          explanationEs: str,
          c1Alternative: { type: ["string", "null"] },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
        },
      },
    },
    strengths: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["turnId", "explanationEs"],
        properties: { turnId: str, explanationEs: str },
      },
    },
    chunks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["expression", "meaningEs", "example"],
        properties: { expression: str, meaningEs: str, example: str },
      },
    },
    exercises: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "prompt", "sampleAnswer", "patternKey"],
        properties: {
          type: { type: "string", enum: ["fill_gap", "rephrase", "spoken_response"] },
          prompt: str,
          sampleAnswer: str,
          patternKey: { type: ["string", "null"] },
        },
      },
    },
  },
} as const;
