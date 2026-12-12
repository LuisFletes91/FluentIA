import { z } from "zod";

/** Structured session report (SPEC.md "Report output"), schemaVersion 1. */
export const REPORT_SCHEMA_VERSION = 1;

export const correctionCategory = z.enum(["grammar", "vocabulary", "word_order", "preposition", "other"]);
export const confidenceLabel = z.enum(["high", "medium", "low"]);

export const reportSchema = z
  .object({
    schemaVersion: z.literal(REPORT_SCHEMA_VERSION),
    summaryEs: z.string().min(1).max(2000),
    corrections: z
      .array(
        z
          .object({
            turnId: z.uuid(),
            original: z.string().min(1).max(500),
            corrected: z.string().min(1).max(500),
            category: correctionCategory,
            patternKey: z.string().min(1).max(120),
            explanationEs: z.string().min(1).max(1000),
            c1Alternative: z.string().max(500).nullable(),
            confidence: confidenceLabel,
          })
          .strict(),
      )
      .max(5),
    strengths: z
      .array(z.object({ turnId: z.uuid(), explanationEs: z.string().min(1).max(1000) }).strict())
      .max(3),
    chunks: z
      .array(
        z
          .object({ expression: z.string().min(1).max(200), meaningEs: z.string().min(1).max(500), example: z.string().min(1).max(500) })
          .strict(),
      )
      .max(5),
    exercises: z
      .array(
        z
          .object({
            type: z.enum(["fill_gap", "rephrase", "spoken_response"]),
            prompt: z.string().min(1).max(1000),
            sampleAnswer: z.string().min(1).max(1000),
            patternKey: z.string().min(1).max(120).nullable(),
          })
          .strict(),
      )
      .max(5),
    pronunciation: z
      .object({ status: z.enum(["not_assessed", "available"]), assessmentIds: z.array(z.uuid()) })
      .strict()
      .refine((p) => p.status === "available" || p.assessmentIds.length === 0, {
        message: "not_assessed reports cannot reference assessments",
      }),
  })
  .strict();

export type Report = z.infer<typeof reportSchema>;
