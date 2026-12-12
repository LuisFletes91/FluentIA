import { z } from "zod";

/**
 * HTTP contracts from SPEC.md. M0 defines and tests the schemas; the endpoints
 * that use them ship in later milestones (M1: sessions/turns/realtime/finish,
 * M2: reviews/progress, M3: pronunciation, M4: export/delete).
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
    durationMinutes: z.number().int().min(5).max(30),
  })
  .strict();

export const createSessionResponse = z.object({ id: z.uuid(), status: z.enum(SESSION_STATUSES) });

export const turnRequest = z
  .object({
    eventId: z.string().min(1).max(200),
    role: z.enum(["user", "assistant"]),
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
export type ReviewAnswerRequest = z.infer<typeof reviewAnswerRequest>;
