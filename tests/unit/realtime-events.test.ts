import { describe, expect, it } from "vitest";
import { parseRealtimeEvent } from "@/lib/voice/events";

describe("realtime event parser", () => {
  it("maps the final learner transcript to a stable event id", () => {
    const raw = JSON.stringify({
      type: "conversation.item.input_audio_transcription.completed",
      event_id: "event_1",
      item_id: "item_abc",
      content_index: 0,
      transcript: " I go to the beach. ",
      usage: { type: "tokens" },
    });
    expect(parseRealtimeEvent(raw)).toEqual({ kind: "final_turn", role: "user", eventId: "item_abc:0", text: "I go to the beach." });
  });

  it("maps the final tutor transcript and defaults content_index to 0", () => {
    const event = parseRealtimeEvent({
      type: "response.output_audio_transcript.done",
      item_id: "item_xyz",
      response_id: "r1",
      output_index: 0,
      transcript: "How was it?",
    });
    expect(event).toEqual({ kind: "final_turn", role: "assistant", eventId: "item_xyz:0", text: "How was it?" });
  });

  it("treats deltas as partials, never as final turns", () => {
    expect(parseRealtimeEvent({ type: "response.output_audio_transcript.delta", item_id: "i1", delta: "Hel" })).toEqual({
      kind: "partial",
      role: "assistant",
      itemId: "i1",
      delta: "Hel",
    });
    expect(parseRealtimeEvent({ type: "conversation.item.input_audio_transcription.delta", item_id: "i2", delta: "I g" })).toMatchObject({
      kind: "partial",
      role: "user",
    });
  });

  it("flags failed transcription and provider errors", () => {
    expect(parseRealtimeEvent({ type: "conversation.item.input_audio_transcription.failed", item_id: "i", error: {} })).toEqual({
      kind: "transcription_failed",
    });
    expect(parseRealtimeEvent({ type: "error", error: { message: "boom" } })).toEqual({ kind: "error", message: "boom" });
  });

  it("ignores everything else and malformed input without throwing", () => {
    expect(parseRealtimeEvent({ type: "session.created" })).toBeNull();
    expect(parseRealtimeEvent("not json")).toBeNull();
    expect(parseRealtimeEvent(null)).toBeNull();
    expect(parseRealtimeEvent(42)).toBeNull();
    expect(parseRealtimeEvent({ type: "response.output_audio_transcript.done", transcript: "no item id" })).toBeNull();
    expect(parseRealtimeEvent({ type: "response.output_audio_transcript.done", item_id: "i", transcript: "   " })).toBeNull();
  });
});
