import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getAllowedEmails, getServerEnv, isMockMode } from "@/lib/env";
import { isEmailAllowed } from "@/lib/auth/allowlist";
import { isValidMockSession, MOCK_SESSION_COOKIE } from "@/lib/auth/mock-session";
import { isApiPath, isPublicPath, SIGN_IN_PAGE, SIGNED_IN_HOME } from "@/lib/auth/routes";

type SessionState = { signedIn: boolean; allowed: boolean };

function unauthorized(request: NextRequest, reason: "unauthenticated" | "forbidden") {
  if (isApiPath(request.nextUrl.pathname)) {
    const status = reason === "unauthenticated" ? 401 : 403;
    return NextResponse.json(
      { code: reason, message: reason === "unauthenticated" ? "Sign in required." : "Account not allowed.", retryable: false },
      { status },
    );
  }
  const url = request.nextUrl.clone();
  url.pathname = SIGN_IN_PAGE;
  url.search = reason === "forbidden" ? "?error=not_allowed" : "";
  return NextResponse.redirect(url);
}

/**
 * First line of defence: refreshes the Supabase session cookie and blocks
 * signed-out or non-allowlisted requests. Pages and API routes still check the
 * user again through the data access layer (src/lib/auth/session.ts).
 */
export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl;
  let response = NextResponse.next({ request });
  let state: SessionState;

  if (isMockMode()) {
    const signedIn = isValidMockSession(request.cookies.get(MOCK_SESSION_COOKIE)?.value);
    state = { signedIn, allowed: signedIn };
  } else {
    const env = getServerEnv();
    const supabase = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    // Do not run code between createServerClient and getClaims().
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    const email = typeof claims?.email === "string" ? claims.email : null;
    state = { signedIn: Boolean(claims?.sub), allowed: isEmailAllowed(email, getAllowedEmails(env)) };
  }

  if (isPublicPath(pathname)) {
    if (pathname === SIGN_IN_PAGE && state.signedIn && state.allowed) {
      const url = request.nextUrl.clone();
      url.pathname = SIGNED_IN_HOME;
      url.search = "";
      return NextResponse.redirect(url);
    }
    return response;
  }
  if (!state.signedIn) return unauthorized(request, "unauthenticated");
  if (!state.allowed) return unauthorized(request, "forbidden");
  return response;
}
