import { describe, expect, it } from "vitest";
import { normalizeForMatch, verifyReport, type VerifiableTurn } from "@/lib/ai/verify-report";
import type { Report } from "@/lib/contracts/report";
import { buildMockReport } from "@/lib/providers/mock/analysis";

const U1 = "6a1f0c2e-0001-4000-8000-0000000000a1";
const A1 = "6a1f0c2e-0001-4000-8000-0000000000a2";
const U2 = "6a1f0c2e-0001-4000-8000-0000000000a3";
const U3 = "6a1f0c2e-0001-4000-8000-0000000000a4";
const MISSING = "6a1f0c2e-0001-4000-8000-0000000000ff";

const turns: VerifiableTurn[] = [
  { id: U1, role: "user", text: "I go to the  beach with my family.", flaggedIncorrect: false },
  { id: A1, role: "assistant", text: "You mentioned the beach, how was it?", flaggedIncorrect: false },
  { id: U2, role: "user", text: "It was delicious, honestly.", flaggedIncorrect: true },
  { id: U3, role: "user", text: "We stayed there all afternoon.", flaggedIncorrect: false },
];

function report(overrides: Partial<Report>): Report {
  return {
    schemaVersion: 1,
    summaryEs: "Resumen.",
    corrections: [],
    strengths: [],
    chunks: [],
    exercises: [],
    pronunciation: { status: "not_assessed", assessmentIds: [] },
    ...overrides,
  };
}
const correction = (turnId: string, original: string) => ({
  turnId,
  original,
  corrected: "fixed",
  category: "grammar" as const,
  patternKey: "p",
  explanationEs: "x",
  c1Alternative: null,
  confidence: "high" as const,
});

describe("verifyReport", () => {
  it("keeps corrections whose original appears in the user turn (case and whitespace insensitive)", () => {
    const result = verifyReport(report({ corrections: [correction(U1, "i go to the beach")] }), turns);
    expect(result.report.corrections).toHaveLength(1);
    expect(result.discarded).toEqual({ corrections: 0, strengths: 0 });
  });

  it("discards an original that is not in the referenced turn", () => {
    const result = verifyReport(report({ corrections: [correction(U1, "I went to the beach")] }), turns);
    expect(result.report.corrections).toEqual([]);
    expect(result.discarded.corrections).toBe(1);
  });

  it("discards assistant turns, unknown turns and flagged turns", () => {
    const result = verifyReport(
      report({
        corrections: [correction(A1, "the beach"), correction(MISSING, "x"), correction(U2, "It was delicious")],
        strengths: [{ turnId: A1, explanationEs: "x" }, { turnId: U2, explanationEs: "x" }, { turnId: U3, explanationEs: "ok" }],
      }),
      turns,
    );
    expect(result.report.corrections).toEqual([]);
    expect(result.report.strengths.map((s) => s.turnId)).toEqual([U3]);
    expect(result.discarded).toEqual({ corrections: 3, strengths: 2 });
  });

  it("always forces pronunciation to not_assessed", () => {
    const result = verifyReport(report({ pronunciation: { status: "available", assessmentIds: [U1] } }), turns);
    expect(result.report.pronunciation).toEqual({ status: "not_assessed", assessmentIds: [] });
  });

  it("normalizes quotes and spacing", () => {
    expect(normalizeForMatch("  It’s   FINE ")).toBe("it's fine");
  });
});

describe("mock analysis", () => {
  it("cites real turn ids with originals copied from the turn", () => {
    const real = [
      { id: "11111111-1111-4111-8111-111111111111", role: "assistant" as const, text: "What did you do?" },
      { id: "22222222-2222-4222-8222-222222222222", role: "user" as const, text: "I go to the beach with my family." },
    ];
    const built = buildMockReport(real);
    expect(built.corrections[0]).toMatchObject({ turnId: real[1]!.id, original: "I go to the beach" });
    const verified = verifyReport(
      built,
      real.map((t) => ({ ...t, flaggedIncorrect: false })),
    );
    expect(verified.discarded).toEqual({ corrections: 0, strengths: 0 });
    expect(built.summaryEs).toContain("[MOCK]");
  });
});
