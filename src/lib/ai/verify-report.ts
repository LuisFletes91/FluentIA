import type { Report } from "@/lib/contracts/report";

export type VerifiableTurn = { id: string; role: "user" | "assistant"; text: string; flaggedIncorrect: boolean };

export type VerifyResult = {
  report: Report;
  discarded: { corrections: number; strengths: number };
};

/** Lowercase, collapse whitespace and unify typographic quotes so cosmetic differences do not fail a match. */
export function normalizeForMatch(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Server-side verification after reportSchema.parse (SPEC "Verify original is
 * present in referenced user turn; reject unsupported claims"). Drops anything
 * that is not backed by a real, unflagged learner turn of this session, and
 * forces pronunciation to "not_assessed" because a transcript is not acoustic
 * evidence.
 */
export function verifyReport(report: Report, turns: readonly VerifiableTurn[]): VerifyResult {
  const usable = new Map(turns.filter((t) => t.role === "user" && !t.flaggedIncorrect).map((t) => [t.id, t]));

  const corrections = report.corrections.filter((correction) => {
    const turn = usable.get(correction.turnId);
    return turn !== undefined && normalizeForMatch(turn.text).includes(normalizeForMatch(correction.original));
  });
  const strengths = report.strengths.filter((strength) => usable.has(strength.turnId));

  return {
    report: {
      ...report,
      corrections,
      strengths,
      pronunciation: { status: "not_assessed", assessmentIds: [] },
    },
    discarded: {
      corrections: report.corrections.length - corrections.length,
      strengths: report.strengths.length - strengths.length,
    },
  };
}
