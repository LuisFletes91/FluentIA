/**
 * Which modules are usable in the current build. The UI must only offer
 * activities that actually work (SPEC: "Before modules ship, show only
 * available activities and adjust plan").
 */
export type ActivityId = "conversation" | "sentence_building" | "pronunciation" | "listening" | "chunks" | "feedback";

export type Activity = {
  id: ActivityId;
  label: string;
  defaultMinutes: number;
  href: string;
  milestone: "M1" | "M2" | "M3";
};

export const ACTIVITIES: readonly Activity[] = [
  { id: "conversation", label: "Conversation", defaultMinutes: 20, href: "/practice/conversation", milestone: "M1" },
  { id: "sentence_building", label: "Think in English", defaultMinutes: 10, href: "/practice/think", milestone: "M3" },
  { id: "pronunciation", label: "Pronunciation lab", defaultMinutes: 10, href: "/practice/pronunciation", milestone: "M3" },
  { id: "listening", label: "Listening", defaultMinutes: 10, href: "/practice/listening", milestone: "M3" },
  { id: "chunks", label: "Chunks review", defaultMinutes: 5, href: "/practice/review", milestone: "M2" },
  { id: "feedback", label: "Feedback review", defaultMinutes: 5, href: "/progress", milestone: "M1" },
];

/** Milestones delivered in this build. M1 ships the voice conversation loop and session reports. */
export const SHIPPED_MILESTONES: ReadonlySet<string> = new Set<string>(["M0", "M1"]);

export function isActivityAvailable(activity: Activity, shipped: ReadonlySet<string> = SHIPPED_MILESTONES) {
  return shipped.has(activity.milestone);
}

export type DailyPlan = {
  targetMinutes: number;
  items: { activity: Activity; minutes: number }[];
  unavailable: Activity[];
};

/**
 * Scales the available activities' default minutes to the user's daily target.
 * Unavailable activities are listed separately and never counted.
 */
export function buildDailyPlan(targetMinutes: number, shipped: ReadonlySet<string> = SHIPPED_MILESTONES): DailyPlan {
  const available = ACTIVITIES.filter((activity) => isActivityAvailable(activity, shipped));
  const unavailable = ACTIVITIES.filter((activity) => !isActivityAvailable(activity, shipped));
  const baseTotal = available.reduce((sum, activity) => sum + activity.defaultMinutes, 0);
  const items = available.map((activity) => ({
    activity,
    minutes: baseTotal === 0 ? 0 : Math.max(1, Math.round((activity.defaultMinutes / baseTotal) * targetMinutes)),
  }));
  return { targetMinutes, items, unavailable };
}
