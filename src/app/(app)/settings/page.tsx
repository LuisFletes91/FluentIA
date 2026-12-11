import { requireUser } from "@/lib/auth/session";
import { getProfileRepository } from "@/lib/data/profile-repository";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage() {
  const user = await requireUser();
  const profile = await getProfileRepository().get(user);
  return (
    <section aria-labelledby="page-title" className="space-y-4">
      <h1 id="page-title" className="text-2xl font-bold">
        Settings
      </h1>
      {user.mock && (
        <p className="rounded-md bg-amber-100 p-3 text-sm text-black">
          Mock mode: settings are stored in server memory and reset when the dev server restarts.
        </p>
      )}
      <SettingsForm profile={profile} />
    </section>
  );
}
