import { signOut } from "@/app/actions";

export function SignOutButton() {
  return (
    <form action={signOut}>
      <button type="submit" className="min-h-11 rounded-md border border-border px-3 py-2 text-sm">
        Sign out
      </button>
    </form>
  );
}
