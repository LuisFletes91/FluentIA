import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MOCK_SESSION_COOKIE, MOCK_SESSION_VALUE } from "@/lib/auth/mock-session";

// Cookie jar used by the mocked next/headers for route handler tests.
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));

const { GET, PATCH } = await import("@/app/api/profile/route");
const { updateSession } = await import("@/lib/supabase/proxy");

function patch(body: string) {
  return new Request("http://localhost/api/profile", {
    method: "PATCH",
    body,
    headers: { "content-type": "application/json" },
  });
}

describe("/api/profile", () => {
  beforeEach(() => jar.clear());

  it("returns 401 with the standard error shape when signed out", async () => {
    const res = await GET();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: "unauthenticated", message: "Sign in required.", retryable: false });
    expect((await PATCH(patch("{}"))).status).toBe(401);
  });

  it("rejects a forged session cookie", async () => {
    jar.set(MOCK_SESSION_COOKIE, "admin");
    expect((await GET()).status).toBe(401);
  });

  it("reads and updates the profile when signed in", async () => {
    jar.set(MOCK_SESSION_COOKIE, MOCK_SESSION_VALUE);
    const res = await PATCH(patch(JSON.stringify({ dailyMinutes: 45, timezone: "America/Tegucigalpa" })));
    expect(res.status).toBe(200);
    const { profile } = await (await GET()).json();
    expect(profile).toMatchObject({ dailyMinutes: 45, timezone: "America/Tegucigalpa" });
  });

  it("validates bodies without echoing values", async () => {
    jar.set(MOCK_SESSION_COOKIE, MOCK_SESSION_VALUE);
    const bad = await PATCH(patch(JSON.stringify({ dailyMinutes: 999 })));
    expect(bad.status).toBe(400);
    const body = await bad.json();
    expect(body).toMatchObject({ code: "invalid_request", retryable: false });
    expect(body.message).not.toContain("999");
    expect((await PATCH(patch("not json"))).status).toBe(400);
    expect((await PATCH(patch(JSON.stringify({ timezone: "Mars/Base" })))).status).toBe(400);
  });

  it("caps payload size", async () => {
    jar.set(MOCK_SESSION_COOKIE, MOCK_SESSION_VALUE);
    const res = await PATCH(patch(JSON.stringify({ timezone: "x".repeat(5000) })));
    expect(res.status).toBe(413);
  });
});

describe("proxy", () => {
  function request(pathname: string, signedIn = false) {
    const req = new NextRequest(new URL(pathname, "http://localhost:3000"));
    if (signedIn) req.cookies.set(MOCK_SESSION_COOKIE, MOCK_SESSION_VALUE);
    return req;
  }

  it("redirects signed-out page requests to sign-in", async () => {
    for (const p of ["/home", "/settings", "/practice/conversation", "/sessions/abc", "/progress"]) {
      const res = await updateSession(request(p));
      expect(res.status).toBe(307);
      expect(new URL(res.headers.get("location")!).pathname).toBe("/");
    }
  });

  it("returns JSON 401 for signed-out API requests", async () => {
    const res = await updateSession(request("/api/profile"));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: "unauthenticated", retryable: false });
  });

  it("lets public paths through and sends signed-in users home", async () => {
    expect((await updateSession(request("/"))).status).toBe(200);
    expect((await updateSession(request("/api/health"))).status).toBe(200);
    const res = await updateSession(request("/", true));
    expect(new URL(res.headers.get("location")!).pathname).toBe("/home");
    expect((await updateSession(request("/home", true))).status).toBe(200);
  });
});
