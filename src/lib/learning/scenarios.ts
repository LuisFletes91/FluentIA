/**
 * Read-only scenario catalog. Must stay in sync with the seed rows in
 * supabase/migrations/*_m0_schema.sql (a unit test checks this).
 */
export type ScenarioMode = "casual" | "business" | "travel" | "food";

export type Scenario = {
  id: string;
  slug: string;
  title: string;
  mode: ScenarioMode;
  difficulty: 1 | 2 | 3;
  /** Role-play brief for the tutor; mirrors scenarios.instructions in the seed migration. */
  instructions: string;
};

export const SCENARIOS: readonly Scenario[] = [
  { id: "6a1f0c2e-0001-4000-8000-000000000001", slug: "weekend", title: "Weekend plans", mode: "casual", difficulty: 1, instructions: "Chat about what the learner did or plans to do on the weekend." },
  { id: "6a1f0c2e-0002-4000-8000-000000000002", slug: "restaurants", title: "Restaurants", mode: "food", difficulty: 1, instructions: "Order food, discuss dishes and share restaurant experiences." },
  { id: "6a1f0c2e-0003-4000-8000-000000000003", slug: "travel", title: "Travel", mode: "travel", difficulty: 1, instructions: "Talk about trips, airports, hotels and asking for directions." },
  { id: "6a1f0c2e-0004-4000-8000-000000000004", slug: "hobbies", title: "Hobbies", mode: "casual", difficulty: 1, instructions: "Discuss hobbies, interests and free-time activities." },
  { id: "6a1f0c2e-0005-4000-8000-000000000005", slug: "supplier-meeting", title: "Supplier meeting", mode: "business", difficulty: 2, instructions: "Role-play a meeting with a supplier: prices, delivery dates and quality." },
  { id: "6a1f0c2e-0006-4000-8000-000000000006", slug: "sales-forecast", title: "Sales forecast", mode: "business", difficulty: 3, instructions: "Present and defend a sales forecast, discussing assumptions and risks." },
  { id: "6a1f0c2e-0007-4000-8000-000000000007", slug: "farm-management", title: "Farm management", mode: "business", difficulty: 3, instructions: "Discuss farm operations, planning, staff and production decisions." },
];

export function findScenario(id: string): Scenario | undefined {
  return SCENARIOS.find((scenario) => scenario.id === id);
}

/** Casual first, then by increasing difficulty (SPEC: professional difficulty increases gradually). */
export function scenariosInPracticeOrder(): Scenario[] {
  return [...SCENARIOS].sort((a, b) => {
    const rank = (s: Scenario) => (s.mode === "casual" ? 0 : 1);
    return rank(a) - rank(b) || a.difficulty - b.difficulty;
  });
}
