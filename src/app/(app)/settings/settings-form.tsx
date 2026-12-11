"use client";

import { useActionState } from "react";
import { ACCENTS, TARGET_LEVELS, type Profile } from "@/lib/contracts/profile";
import { saveSettings, type SettingsState } from "./actions";

const initial: SettingsState = { status: "idle", message: "" };
const field = "w-full rounded-md border border-border bg-surface px-3 py-3 text-base";

export function SettingsForm({ profile }: { profile: Profile }) {
  const [state, action, pending] = useActionState(saveSettings, initial);

  return (
    <form action={action} className="max-w-md space-y-4">
      <div className="space-y-1">
        <label htmlFor="targetLevel" className="block text-sm font-medium">Target level</label>
        <select id="targetLevel" name="targetLevel" defaultValue={profile.targetLevel} className={field}>
          {TARGET_LEVELS.map((level) => (
            <option key={level} value={level}>{level}</option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor="dailyMinutes" className="block text-sm font-medium">Daily practice (minutes, 10–60)</label>
        <input id="dailyMinutes" name="dailyMinutes" type="number" min={10} max={60} step={5} defaultValue={profile.dailyMinutes} className={field} />
      </div>
      <div className="space-y-1">
        <label htmlFor="sessionMinutes" className="block text-sm font-medium">Conversation session length (minutes, 5–30)</label>
        <input id="sessionMinutes" name="sessionMinutes" type="number" min={5} max={30} defaultValue={profile.sessionMinutes} className={field} />
      </div>
      <div className="space-y-1">
        <label htmlFor="accent" className="block text-sm font-medium">Tutor accent</label>
        <select id="accent" name="accent" defaultValue={profile.voicePreferences.accent} className={field}>
          {ACCENTS.map((accent) => (
            <option key={accent} value={accent}>{accent === "en-US" ? "American English (en-US)" : "British English (en-GB)"}</option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor="speechRate" className="block text-sm font-medium">Speech rate (0.75–1.25, where supported)</label>
        <input id="speechRate" name="speechRate" type="number" min={0.75} max={1.25} step={0.05} defaultValue={profile.voicePreferences.speechRate} className={field} />
      </div>
      <div className="space-y-1">
        <label htmlFor="timezone" className="block text-sm font-medium">Timezone (IANA, e.g. America/Tegucigalpa)</label>
        <input id="timezone" name="timezone" type="text" defaultValue={profile.timezone} className={field} />
      </div>
      <button type="submit" disabled={pending} className="min-h-11 rounded-md bg-accent px-4 py-3 font-semibold text-accent-contrast disabled:opacity-60">
        {pending ? "Saving…" : "Save settings"}
      </button>
      <p role="status" aria-live="polite" className={state.status === "error" ? "text-red-600 dark:text-red-400" : "text-muted"}>
        {state.message}
      </p>
    </form>
  );
}
