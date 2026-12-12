"use client";

import { useActionState } from "react";
import { signIn, type SignInState } from "@/app/actions";

const initial: SignInState = { status: "idle", message: "" };

export function LoginForm({ mock, mockEmail }: { mock: boolean; mockEmail: string }) {
  const [state, action, pending] = useActionState(signIn, initial);

  return (
    <form action={action} className="space-y-4" noValidate>
      <div className="space-y-1">
        <label htmlFor="email" className="block text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={mock ? mockEmail : ""}
          className="w-full rounded-md border border-border bg-surface px-3 py-3 text-base"
          aria-describedby="login-status"
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-accent px-4 py-3 font-semibold text-accent-contrast disabled:opacity-60"
      >
        {pending ? "Signing in…" : mock ? "Sign in as mock learner" : "Send sign-in link"}
      </button>
      <p id="login-status" role="status" aria-live="polite" className={state.status === "error" ? "text-red-600 dark:text-red-400" : "text-muted"}>
        {state.message}
      </p>
    </form>
  );
}
