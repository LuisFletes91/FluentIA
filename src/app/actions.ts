"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAllowedEmails, getServerEnv, isMockMode } from "@/lib/env";
import { isEmailAllowed } from "@/lib/auth/allowlist";
import { MOCK_SESSION_COOKIE, MOCK_SESSION_VALUE } from "@/lib/auth/mock-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type SignInState = { status: "idle" | "sent" | "error"; message: string };

const emailSchema = z.email().max(254);

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = emailSchema.safeParse(String(formData.get("email") ?? "").trim());
  if (!parsed.success) return { status: "error", message: "Enter a valid email address." };
  const email = parsed.data.toLowerCase();

  // Same message for unknown emails and failures: do not reveal the allowlist.
  if (!isEmailAllowed(email, getAllowedEmails())) {
    return { status: "error", message: "This account is not allowed to use FluentAI." };
  }

  if (isMockMode()) {
    const cookieStore = await cookies();
    cookieStore.set(MOCK_SESSION_COOKIE, MOCK_SESSION_VALUE, {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      maxAge: 60 * 60 * 8,
    });
    redirect("/home");
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${getServerEnv().NEXT_PUBLIC_SITE_URL}/auth/confirm` },
  });
  if (error) return { status: "error", message: "Could not send the sign-in link. Try again later." };
  return { status: "sent", message: "Check your inbox for the sign-in link." };
}

export async function signOut(): Promise<void> {
  if (isMockMode()) {
    (await cookies()).delete(MOCK_SESSION_COOKIE);
  } else {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect("/");
}
