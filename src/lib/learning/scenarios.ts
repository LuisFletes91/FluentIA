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
};

export const SCENARIOS: readonly Scenario[] = [
  { id: "6a1f0c2e-0001-4000-8000-000000000001", slug: "weekend", title: "Weekend plans", mode: "casual", difficulty: 1 },
  { id: "6a1f0c2e-0002-4000-8000-000000000002", slug: "restaurants", title: "Restaurants", mode: "food", difficulty: 1 },
  { id: "6a1f0c2e-0003-4000-8000-000000000003", slug: "travel", title: "Travel", mode: "travel", difficulty: 1 },
  { id: "6a1f0c2e-0004-4000-8000-000000000004", slug: "hobbies", title: "Hobbies", mode: "casual", difficulty: 1 },
  { id: "6a1f0c2e-0005-4000-8000-000000000005", slug: "supplier-meeting", title: "Supplier meeting", mode: "business", difficulty: 2 },
  { id: "6a1f0c2e-0006-4000-8000-000000000006", slug: "sales-forecast", title: "Sales forecast", mode: "business", difficulty: 3 },
  { id: "6a1f0c2e-0007-4000-8000-000000000007", slug: "farm-management", title: "Farm management", mode: "business", difficulty: 3 },
];
