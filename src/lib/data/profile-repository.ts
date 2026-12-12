import "server-only";
import { isMockMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DEFAULT_PROFILE, profileSchema, type Profile, type ProfileUpdate } from "@/lib/contracts/profile";
import type { AuthUser } from "@/lib/auth/types";
import { createMemoryProfileStore } from "@/lib/data/memory-profile-store";

export interface ProfileRepository {
  get(user: AuthUser): Promise<Profile>;
  update(user: AuthUser, update: ProfileUpdate): Promise<Profile>;
}

type ProfileRow = {
  native_language: string;
  target_level: string;
  daily_minutes: number;
  session_minutes: number;
  voice_preferences: unknown;
  timezone: string;
};

function fromRow(row: ProfileRow): Profile {
  return profileSchema.parse({
    nativeLanguage: row.native_language,
    targetLevel: row.target_level,
    dailyMinutes: row.daily_minutes,
    sessionMinutes: row.session_minutes,
    voicePreferences: row.voice_preferences,
    timezone: row.timezone,
  });
}

function toRow(update: ProfileUpdate): Partial<ProfileRow> {
  const row: Partial<ProfileRow> = {};
  if (update.targetLevel !== undefined) row.target_level = update.targetLevel;
  if (update.dailyMinutes !== undefined) row.daily_minutes = update.dailyMinutes;
  if (update.sessionMinutes !== undefined) row.session_minutes = update.sessionMinutes;
  if (update.voicePreferences !== undefined) row.voice_preferences = update.voicePreferences;
  if (update.timezone !== undefined) row.timezone = update.timezone;
  return row;
}

const COLUMNS = "native_language,target_level,daily_minutes,session_minutes,voice_preferences,timezone";

/** RLS-scoped repository: uses the signed-in user's session, never the service role. */
const supabaseProfileRepository: ProfileRepository = {
  async get(user) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.from("profiles").select(COLUMNS).eq("user_id", user.id).maybeSingle();
    if (error) throw new Error("Could not load profile.");
    if (!data) {
      const { data: inserted, error: insertError } = await supabase
        .from("profiles")
        .insert({ user_id: user.id })
        .select(COLUMNS)
        .single();
      if (insertError || !inserted) throw new Error("Could not create profile.");
      return fromRow(inserted as ProfileRow);
    }
    return fromRow(data as ProfileRow);
  },
  async update(user, update) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("profiles")
      .update(toRow(update))
      .eq("user_id", user.id)
      .select(COLUMNS)
      .single();
    if (error || !data) throw new Error("Could not update profile.");
    return fromRow(data as ProfileRow);
  },
};

const memoryStore = createMemoryProfileStore(DEFAULT_PROFILE);

export function getProfileRepository(): ProfileRepository {
  return isMockMode() ? memoryStore : supabaseProfileRepository;
}
