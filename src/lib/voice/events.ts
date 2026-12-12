import { z } from "zod";

/**
 * Tolerant parser for the OpenAI Realtime GA data-channel events FluentAI
 * cares about. Everything else is ignored (returns null). Only FINAL events
 * become persisted turns; deltas are live captions and are never stored.
 *
 * Final events (https://developers.openai.com/api/docs/guides/realtime-transcription):
 *  - learner: conversation.item.input_audio_transcription.completed
 *  - tutor:   response.output_audio_transcript.done
 * Turn identity is `${item_id}:${content_index}`, stable across reconnects.
 */
export type RealtimeEvent =
  | { kind: "final_turn"; role: "user" | "assistant"; eventId: string; text: string }
  | { kind: "partial"; role: "user" | "assistant"; itemId: string; delta: string }
  | { kind: "transcription_failed" }
  | { kind: "error"; message: string };

const itemRef = { item_id: z.string().min(1).max(150), content_index: z.number().int().nonnegative().optional() };

const userCompleted = z.looseObject({
  type: z.literal("conversation.item.input_audio_transcription.completed"),
  ...itemRef,
  transcript: z.string(),
});
const assistantDone = z.looseObject({
  type: z.literal("response.output_audio_transcript.done"),
  ...itemRef,
  transcript: z.string(),
});
const userDelta = z.looseObject({
  type: z.literal("conversation.item.input_audio_transcription.delta"),
  item_id: z.string().min(1).max(150),
  delta: z.string(),
});
const assistantDelta = z.looseObject({
  type: z.literal("response.output_audio_transcript.delta"),
  item_id: z.string().min(1).max(150),
  delta: z.string(),
});
const failed = z.looseObject({ type: z.literal("conversation.item.input_audio_transcription.failed") });
const errorEvent = z.looseObject({
  type: z.literal("error"),
  error: z.looseObject({ message: z.string().optional() }).optional(),
});

export function turnEventId(itemId: string, contentIndex: number | undefined): string {
  return `${itemId}:${contentIndex ?? 0}`;
}

export function parseRealtimeEvent(raw: unknown): RealtimeEvent | null {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (typeof value !== "object" || value === null) return null;

  const user = userCompleted.safeParse(value);
  if (user.success) {
    const text = user.data.transcript.trim();
    return text ? { kind: "final_turn", role: "user", eventId: turnEventId(user.data.item_id, user.data.content_index), text } : null;
  }
  const assistant = assistantDone.safeParse(value);
  if (assistant.success) {
    const text = assistant.data.transcript.trim();
    return text
      ? { kind: "final_turn", role: "assistant", eventId: turnEventId(assistant.data.item_id, assistant.data.content_index), text }
      : null;
  }
  const uDelta = userDelta.safeParse(value);
  if (uDelta.success) return { kind: "partial", role: "user", itemId: uDelta.data.item_id, delta: uDelta.data.delta };
  const aDelta = assistantDelta.safeParse(value);
  if (aDelta.success) return { kind: "partial", role: "assistant", itemId: aDelta.data.item_id, delta: aDelta.data.delta };
  if (failed.safeParse(value).success) return { kind: "transcription_failed" };
  const err = errorEvent.safeParse(value);
  if (err.success) return { kind: "error", message: err.data.error?.message ?? "The voice provider reported an error." };
  return null;
}
