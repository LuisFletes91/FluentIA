import { z } from "zod";

/**
 * HTTP contracts from SPEC.md. M1 ships sessions/turns/realtime/finish/analyze;
 * M2: reviews/progress, M3: pronunciation, M4: export/delete.
 */
export const SESSION_MODES = ["conversation", "think"] as const;
export const SESSION_STATUSES = [
  "created",
  "active",
  "ending",
  "analyzing",
  "completed",
  "recoverable_error",
] as const;

export const MAX_TURN_TEXT_CHARS = 4000;

export const createSessionRequest = z
  .object({
    scenarioId: z.uuid(),
    mode: z.enum(SESSION_MODES),
    /** Optional: falls back to the profile session length, then FLUENTAI_SESSION_DEFAULT_MINUTES. */
    durationMinutes: z.number().int().min(5).max(30).optional(),
  })
  .strict();

export const createSessionResponse = z.object({
  id: z.uuid(),
  status: z.enum(SESSION_STATUSES),
  durationLimitMinutes: z.number().int().min(5).max(30),
});

export const TURN_ROLES = ["user", "assistant"] as const;
export const FINISH_REASONS = ["user", "timeout", "connection_lost"] as const;

export const finishRequest = z
  .object({ transcriptComplete: z.boolean(), reason: z.enum(FINISH_REASONS) })
  .strict();

export const flagTurnRequest = z.object({ flaggedIncorrect: z.boolean() }).strict();

export const turnResponse = z.object({
  id: z.uuid(),
  eventId: z.string(),
  duplicate: z.boolean(),
});

export const turnRequest = z
  .object({
    eventId: z.string().min(1).max(200),
    role: z.enum(TURN_ROLES),
    text: z.string().min(1).max(MAX_TURN_TEXT_CHARS),
    startMs: z.number().int().nonnegative().optional(),
    endMs: z.number().int().nonnegative().optional(),
  })
  .strict()
  .refine((turn) => turn.startMs === undefined || turn.endMs === undefined || turn.endMs >= turn.startMs, {
    message: "endMs must be >= startMs",
    path: ["endMs"],
  });

export const reviewAnswerRequest = z.object({ rating: z.enum(["again", "good", "easy"]) }).strict();
export const reviewAnswerResponse = z.object({ nextDueAt: z.iso.datetime() });

export type CreateSessionRequest = z.infer<typeof createSessionRequest>;
export type TurnRequest = z.infer<typeof turnRequest>;
export type FinishRequest = z.infer<typeof finishRequest>;
export type FinishReason = (typeof FINISH_REASONS)[number];
export type FlagTurnRequest = z.infer<typeof flagTurnRequest>;
export type SessionStatus = (typeof SESSION_STATUSES)[number];
export type ReviewAnswerRequest = z.infer<typeof reviewAnswerRequest>;
