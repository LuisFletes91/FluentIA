import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAllowedEmails, getServerEnv, isMockMode } from "@/lib/env";
import { isEmailAllowed } from "@/lib/auth/allowlist";
import { isValidMockSession, MOCK_SESSION_COOKIE, MOCK_USER_ID } from "@/lib/auth/mock-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AuthUser } from "@/lib/auth/types";

export type AuthResult =
  | { status: "signed_in"; user: AuthUser }
  | { status: "signed_out" }
  | { status: "forbidden" };

/**
 * Data access layer for identity. Every page and API route calls this, even
 * though the proxy already filtered the request.
 */
export const getAuthResult = cache(async (): Promise<AuthResult> => {
  if (isMockMode()) {
    const cookieStore = await cookies();
    if (!isValidMockSession(cookieStore.get(MOCK_SESSION_COOKIE)?.value)) return { status: "signed_out" };
    return {
      status: "signed_in",
      user: { id: MOCK_USER_ID, email: getServerEnv().FLUENTAI_MOCK_USER_EMAIL, mock: true },
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return { status: "signed_out" };
  const email = typeof claims.email === "string" ? claims.email : "";
  if (!isEmailAllowed(email, getAllowedEmails())) return { status: "forbidden" };
  return { status: "signed_in", user: { id: claims.sub, email, mock: false } };
});

/** For pages: redirects to sign-in when there is no allowed user. */
export async function requireUser(): Promise<AuthUser> {
  const result = await getAuthResult();
  if (result.status === "signed_out") redirect("/");
  if (result.status === "forbidden") redirect("/?error=not_allowed");
  return result.user;
}
