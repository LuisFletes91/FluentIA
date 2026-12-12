"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { getProfileRepository } from "@/lib/data/profile-repository";
import { isValidTimezone, profileUpdateSchema } from "@/lib/contracts/profile";

export type SettingsState = { status: "idle" | "saved" | "error"; message: string };

export async function saveSettings(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const user = await requireUser();
  const parsed = profileUpdateSchema.safeParse({
    targetLevel: formData.get("targetLevel"),
    dailyMinutes: Number(formData.get("dailyMinutes")),
    sessionMinutes: Number(formData.get("sessionMinutes")),
    timezone: String(formData.get("timezone") ?? ""),
    voicePreferences: {
      accent: formData.get("accent"),
      speechRate: Number(formData.get("speechRate")),
    },
  });
  if (!parsed.success || (parsed.data.timezone && !isValidTimezone(parsed.data.timezone))) {
    return { status: "error", message: "Some values are out of range. Check the fields and try again." };
  }
  try {
    await getProfileRepository().update(user, parsed.data);
  } catch {
    return { status: "error", message: "Could not save settings. Try again." };
  }
  revalidatePath("/home");
  return { status: "saved", message: "Settings saved." };
}
