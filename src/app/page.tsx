import { Suspense } from "react";
import { getServerEnv, isMockMode } from "@/lib/env";
import { LoginForm } from "@/app/login-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function LoginNotice({ searchParams }: { searchParams: SearchParams }) {
  const { error } = await searchParams;
  if (error === "not_allowed") {
    return <p role="alert" className="text-red-600 dark:text-red-400">This account is not allowed to use FluentAI.</p>;
  }
  if (error === "auth_failed") {
    return <p role="alert" className="text-red-600 dark:text-red-400">The sign-in link is invalid or expired.</p>;
  }
  return null;
}

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const mock = isMockMode();
  return (
    <main id="main" className="mx-auto flex min-h-[80dvh] max-w-md flex-col justify-center gap-6 px-4 py-10">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">FluentAI</h1>
        <p className="text-muted">Private English coach · B2 → conversational C1</p>
      </header>
      <Suspense fallback={null}>
        <LoginNotice searchParams={searchParams} />
      </Suspense>
      <LoginForm mock={mock} mockEmail={getServerEnv().FLUENTAI_MOCK_USER_EMAIL} />
      <p className="text-xs text-muted">
        {mock
          ? "Mock sign-in: no email is sent and no real account is used."
          : "Only allowlisted accounts can sign in. We email you a one-time link."}
      </p>
    </main>
  );
}
