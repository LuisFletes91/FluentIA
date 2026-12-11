import { describe, expect, it } from "vitest";
import { isEmailAllowed } from "@/lib/auth/allowlist";
import { isApiPath, isPublicPath } from "@/lib/auth/routes";
import { isNavActive, NAV_ITEMS } from "@/lib/navigation";

describe("allowlist", () => {
  it("matches case-insensitively and rejects missing emails", () => {
    expect(isEmailAllowed(" ME@example.com ", ["me@example.com"])).toBe(true);
    expect(isEmailAllowed("other@example.com", ["me@example.com"])).toBe(false);
    expect(isEmailAllowed(null, ["me@example.com"])).toBe(false);
    expect(isEmailAllowed("", [])).toBe(false);
  });
});

describe("route classification", () => {
  it("only exposes sign-in, auth callbacks and health publicly", () => {
    expect(isPublicPath("/")).toBe(true);
    expect(isPublicPath("/auth/confirm")).toBe(true);
    expect(isPublicPath("/api/health")).toBe(true);
    for (const p of ["/home", "/settings", "/api/profile", "/sessions/x", "/authx"]) {
      expect(isPublicPath(p)).toBe(false);
    }
    expect(isApiPath("/api/profile")).toBe(true);
    expect(isApiPath("/apidocs")).toBe(false);
  });
});

describe("navigation", () => {
  it("covers every SPEC route and highlights nested paths", () => {
    expect(NAV_ITEMS.map((i) => i.href)).toEqual([
      "/home",
      "/practice/conversation",
      "/practice/review",
      "/practice/think",
      "/practice/pronunciation",
      "/practice/listening",
      "/progress",
      "/settings",
    ]);
    expect(isNavActive("/practice/review", "/practice/review")).toBe(true);
    expect(isNavActive("/practice/reviewer", "/practice/review")).toBe(false);
  });
});
