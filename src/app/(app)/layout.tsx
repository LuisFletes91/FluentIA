import { Suspense } from "react";
import Link from "next/link";
import { AppNav } from "@/components/app-nav";
import { SignOutButton } from "@/components/sign-out-button";
import { requireUser } from "@/lib/auth/session";

async function AuthGate({ children }: { children: React.ReactNode }) {
  // Re-check identity on the server for every authenticated page.
  await requireUser();
  return children;
}

async function AccountBadge() {
  const user = await requireUser();
  return (
    <span className="truncate text-sm text-muted" data-testid="account-email">
      {user.email}
      {user.mock ? " (mock)" : ""}
    </span>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col md:flex-row">
      <aside className="border-b border-border md:w-56 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between gap-2 px-4 pt-3">
          <Link href="/home" className="text-lg font-bold">
            FluentAI
          </Link>
        </div>
        <AppNav />
      </aside>
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-end gap-3 border-b border-border px-4 py-2">
          <Suspense fallback={<span className="text-sm text-muted">…</span>}>
            <AccountBadge />
          </Suspense>
          <SignOutButton />
        </header>
        <main id="main" className="flex-1 px-4 py-6">
          <Suspense fallback={<p className="text-muted">Loading…</p>}>
            <AuthGate>{children}</AuthGate>
          </Suspense>
        </main>
      </div>
    </div>
  );
}
