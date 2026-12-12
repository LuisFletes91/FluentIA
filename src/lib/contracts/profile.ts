import { z } from "zod";

export const ACCENTS = ["en-US", "en-GB"] as const;
export const TARGET_LEVELS = ["B2+", "C1"] as const;

export const voicePreferencesSchema = z
  .object({
    accent: z.enum(ACCENTS).default("en-US"),
    /** Applied only by providers that support speed control. */
    speechRate: z.number().min(0.75).max(1.25).default(1),
  })
  .strict();

export const profileSchema = z
  .object({
    nativeLanguage: z.literal("es"),
    targetLevel: z.enum(TARGET_LEVELS),
    dailyMinutes: z.number().int().min(10).max(60),
    sessionMinutes: z.number().int().min(5).max(30),
    voicePreferences: voicePreferencesSchema,
    timezone: z.string().min(1).max(64),
  })
  .strict();

export type Profile = z.infer<typeof profileSchema>;

export const profileUpdateSchema = profileSchema.omit({ nativeLanguage: true }).partial().strict();
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;

export const DEFAULT_PROFILE: Profile = {
  nativeLanguage: "es",
  targetLevel: "C1",
  dailyMinutes: 60,
  sessionMinutes: 20,
  voicePreferences: { accent: "en-US", speechRate: 1 },
  timezone: "UTC",
};

export function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}
