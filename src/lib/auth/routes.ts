/** Paths reachable without a session. Everything else requires sign-in. */
const PUBLIC_PATHS = ["/", "/api/health"];
const PUBLIC_PREFIXES = ["/auth/"];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.includes(pathname) || PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

export const SIGNED_IN_HOME = "/home";
export const SIGN_IN_PAGE = "/";
