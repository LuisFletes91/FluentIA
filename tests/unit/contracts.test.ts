import { describe, expect, it } from "vitest";
import { createSessionRequest, finishRequest, flagTurnRequest, reviewAnswerRequest, turnRequest } from "@/lib/contracts/api";
import { DEFAULT_PROFILE, isValidTimezone, profileSchema, profileUpdateSchema } from "@/lib/contracts/profile";
import { reportSchema } from "@/lib/contracts/report";
import { MOCK_REPORT } from "@/lib/providers/mock/fixtures";

const uuid = "6a1f0c2e-0001-4000-8000-000000000001";

describe("HTTP contracts", () => {
  it("validates session creation", () => {
    expect(createSessionRequest.safeParse({ scenarioId: uuid, mode: "conversation", durationMinutes: 20 }).success).toBe(true);
    expect(createSessionRequest.safeParse({ scenarioId: "x", mode: "conversation", durationMinutes: 20 }).success).toBe(false);
    expect(createSessionRequest.safeParse({ scenarioId: uuid, mode: "conversation", durationMinutes: 90 }).success).toBe(false);
    expect(createSessionRequest.safeParse({ scenarioId: uuid, mode: "conversation", durationMinutes: 20, extra: 1 }).success).toBe(false);
  });

  it("validates turns and caps text length", () => {
    expect(turnRequest.safeParse({ eventId: "e1", role: "user", text: "Hi", startMs: 0, endMs: 10 }).success).toBe(true);
    expect(turnRequest.safeParse({ eventId: "e1", role: "user", text: "Hi", startMs: 10, endMs: 5 }).success).toBe(false);
    expect(turnRequest.safeParse({ eventId: "e1", role: "system", text: "Hi" }).success).toBe(false);
    expect(turnRequest.safeParse({ eventId: "e1", role: "user", text: "a".repeat(4001) }).success).toBe(false);
  });

  it("allows omitting durationMinutes (server decides)", () => {
    expect(createSessionRequest.safeParse({ scenarioId: uuid, mode: "conversation" }).success).toBe(true);
    expect(createSessionRequest.safeParse({ scenarioId: uuid, mode: "conversation", durationMinutes: 4 }).success).toBe(false);
  });

  it("validates finish and flag bodies", () => {
    expect(finishRequest.safeParse({ transcriptComplete: true, reason: "user" }).success).toBe(true);
    expect(finishRequest.safeParse({ transcriptComplete: false, reason: "connection_lost" }).success).toBe(true);
    expect(finishRequest.safeParse({ transcriptComplete: false, reason: "timeout" }).success).toBe(true);
    expect(finishRequest.safeParse({ transcriptComplete: true, reason: "other" }).success).toBe(false);
    expect(finishRequest.safeParse({ reason: "user" }).success).toBe(false);
    expect(finishRequest.safeParse({ transcriptComplete: true, reason: "user", extra: 1 }).success).toBe(false);
    expect(flagTurnRequest.safeParse({ flaggedIncorrect: true }).success).toBe(true);
    expect(flagTurnRequest.safeParse({ flaggedIncorrect: "true" }).success).toBe(false);
  });

  it("validates review ratings", () => {
    expect(reviewAnswerRequest.safeParse({ rating: "good" }).success).toBe(true);
    expect(reviewAnswerRequest.safeParse({ rating: 5 }).success).toBe(false);
  });
});

describe("profile contract", () => {
  it("accepts defaults and enforces ranges", () => {
    expect(profileSchema.parse(DEFAULT_PROFILE)).toEqual(DEFAULT_PROFILE);
    expect(profileUpdateSchema.safeParse({ dailyMinutes: 9 }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ dailyMinutes: 61 }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ sessionMinutes: 31 }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ nativeLanguage: "es" }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ voicePreferences: { accent: "en-AU", speechRate: 1 } }).success).toBe(false);
  });

  it("validates IANA timezones", () => {
    expect(isValidTimezone("America/Tegucigalpa")).toBe(true);
    expect(isValidTimezone("Mars/Base")).toBe(false);
  });
});

describe("report contract", () => {
  it("accepts the mock fixture", () => {
    expect(reportSchema.safeParse(MOCK_REPORT).success).toBe(true);
  });

  it("rejects invalid AI output", () => {
    const tooMany = { ...MOCK_REPORT, corrections: Array(6).fill(MOCK_REPORT.corrections[0]) };
    expect(reportSchema.safeParse(tooMany).success).toBe(false);
    const badTurn = { ...MOCK_REPORT, corrections: [{ ...MOCK_REPORT.corrections[0], turnId: "turn-1" }] };
    expect(reportSchema.safeParse(badTurn).success).toBe(false);
    const badCategory = { ...MOCK_REPORT, corrections: [{ ...MOCK_REPORT.corrections[0], category: "pronunciation" }] };
    expect(reportSchema.safeParse(badCategory).success).toBe(false);
    const fakePronunciation = { ...MOCK_REPORT, pronunciation: { status: "not_assessed", assessmentIds: [uuid] } };
    expect(reportSchema.safeParse(fakePronunciation).success).toBe(false);
    expect(reportSchema.safeParse({ ...MOCK_REPORT, schemaVersion: 2 }).success).toBe(false);
    expect(reportSchema.safeParse({ ...MOCK_REPORT, score: 87 }).success).toBe(false);
  });
});
