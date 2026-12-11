import { profileSchema, type Profile, type ProfileUpdate } from "@/lib/contracts/profile";
import type { AuthUser } from "@/lib/auth/types";

/**
 * MOCK STORE: in-memory profiles for FLUENTAI_MODE=mock. Data lives in the
 * server process and is lost on restart. Live mode uses Supabase.
 */
export function createMemoryProfileStore(defaults: Profile) {
  const globalKey = "__fluentaiMockProfiles" as const;
  const holder = globalThis as typeof globalThis & { [globalKey]?: Map<string, Profile> };
  const profiles = (holder[globalKey] ??= new Map<string, Profile>());

  return {
    async get(user: AuthUser): Promise<Profile> {
      return structuredClone(profiles.get(user.id) ?? defaults);
    },
    async update(user: AuthUser, update: ProfileUpdate): Promise<Profile> {
      const current = profiles.get(user.id) ?? defaults;
      const next = profileSchema.parse({
        ...current,
        ...update,
        voicePreferences: { ...current.voicePreferences, ...update.voicePreferences },
      });
      profiles.set(user.id, next);
      return structuredClone(next);
    },
    reset() {
      profiles.clear();
    },
  };
}
