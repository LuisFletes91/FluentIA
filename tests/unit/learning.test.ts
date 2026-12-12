import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_PROFILE } from "@/lib/contracts/profile";
import { createMemoryProfileStore } from "@/lib/data/memory-profile-store";
import { ACTIVITIES, buildDailyPlan, SHIPPED_MILESTONES } from "@/lib/learning/features";
import { SCENARIOS, scenariosInPracticeOrder } from "@/lib/learning/scenarios";

describe("daily plan", () => {
  it("shows no activities when nothing has shipped instead of inventing a plan", () => {
    const plan = buildDailyPlan(60, new Set(["M0"]));
    expect(plan.items).toEqual([]);
    expect(plan.unavailable).toHaveLength(ACTIVITIES.length);
  });

  it("offers only the M1 activities in this build", () => {
    expect(SHIPPED_MILESTONES.has("M1")).toBe(true);
    expect(SHIPPED_MILESTONES.has("M2")).toBe(false);
    const plan = buildDailyPlan(60);
    expect(plan.items.map((i) => i.activity.id)).toEqual(["conversation", "feedback"]);
    expect(plan.unavailable.map((a) => a.id)).toEqual(["sentence_building", "pronunciation", "listening", "chunks"]);
  });

  it("uses the SPEC defaults when every module ships", () => {
    const plan = buildDailyPlan(60, new Set(["M0", "M1", "M2", "M3"]));
    expect(Object.fromEntries(plan.items.map((i) => [i.activity.id, i.minutes]))).toEqual({
      conversation: 20,
      sentence_building: 10,
      pronunciation: 10,
      listening: 10,
      chunks: 5,
      feedback: 5,
    });
  });

  it("scales only available activities to the target", () => {
    const plan = buildDailyPlan(30, new Set(["M1"]));
    expect(plan.items.map((i) => [i.activity.id, i.minutes])).toEqual([
      ["conversation", 24],
      ["feedback", 6],
    ]);
  });
});

describe("scenario catalog", () => {
  it("matches the seeded migration rows", () => {
    const dir = path.resolve(__dirname, "../../supabase/migrations");
    const sql = readdirSync(dir).map((f) => readFileSync(path.join(dir, f), "utf8")).join("\n");
    for (const s of SCENARIOS) {
      expect(sql).toContain(`('${s.id}', '${s.slug}', '${s.title}', '${s.mode}', ${s.difficulty},`);
    }
    expect(SCENARIOS.map((s) => s.slug)).toEqual([
      "weekend",
      "restaurants",
      "travel",
      "hobbies",
      "supplier-meeting",
      "sales-forecast",
      "farm-management",
    ]);
  });
});

describe("scenario ordering", () => {
  it("lists casual scenarios first and keeps professional difficulty increasing", () => {
    const ordered = scenariosInPracticeOrder();
    expect(ordered.slice(0, 2).map((s) => s.mode)).toEqual(["casual", "casual"]);
    const business = ordered.filter((s) => s.mode === "business").map((s) => s.difficulty);
    expect(business).toEqual([...business].sort());
  });

  it("carries the same instructions as the seed migration", () => {
    const dir = path.resolve(__dirname, "../../supabase/migrations");
    const sql = readdirSync(dir).map((f) => readFileSync(path.join(dir, f), "utf8")).join("\n");
    for (const s of SCENARIOS) expect(sql).toContain(`'${s.instructions}'`);
  });
});

describe("mock profile store", () => {
  const user = { id: "u1", email: "learner@fluentai.test", mock: true };

  it("persists validated updates and merges voice preferences", async () => {
    const store = createMemoryProfileStore(DEFAULT_PROFILE);
    store.reset();
    await store.update(user, { dailyMinutes: 30, voicePreferences: { accent: "en-GB", speechRate: 0.9 } });
    const profile = await store.get(user);
    expect(profile.dailyMinutes).toBe(30);
    expect(profile.voicePreferences).toEqual({ accent: "en-GB", speechRate: 0.9 });
    await expect(store.update(user, { dailyMinutes: 5 })).rejects.toThrow();
    expect((await store.get(user)).dailyMinutes).toBe(30);
  });
});
