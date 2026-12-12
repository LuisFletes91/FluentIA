import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { isMockMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const OTP_TYPES: readonly EmailOtpType[] = ["email", "magiclink", "signup", "invite", "recovery", "email_change"];

/** Handles the email sign-in link (PKCE `code` or `token_hash`). */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const fail = NextResponse.redirect(new URL("/?error=auth_failed", url.origin));
  if (isMockMode()) return fail;

  const supabase = await createSupabaseServerClient();
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return fail;
  } else if (tokenHash && type && OTP_TYPES.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (error) return fail;
  } else {
    return fail;
  }
  // The proxy enforces the allowlist on the next request.
  return NextResponse.redirect(new URL("/home", url.origin));
}
