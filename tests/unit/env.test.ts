import { describe, expect, it } from "vitest";
import { EnvConfigError, getAllowedEmails, parseServerEnv } from "@/lib/env";

describe("parseServerEnv", () => {
  it("defaults to mock mode with paid calls disabled", () => {
    const env = parseServerEnv({ NODE_ENV: "development" });
    expect(env.FLUENTAI_MODE).toBe("mock");
    expect(env.FLUENTAI_ALLOW_PAID_CALLS).toBe(false);
    expect(getAllowedEmails(env)).toEqual(["learner@fluentai.test"]);
  });

  it("treats empty strings as unset", () => {
    const env = parseServerEnv({ NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: "", OPENAI_API_KEY: "" });
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBeUndefined();
    expect(env.OPENAI_API_KEY).toBeUndefined();
  });

  it("refuses mock mode in production", () => {
    expect(() => parseServerEnv({ NODE_ENV: "production", FLUENTAI_MODE: "mock" })).toThrow(EnvConfigError);
  });

  it("requires Supabase settings and an allowlist in live mode", () => {
    expect(() => parseServerEnv({ FLUENTAI_MODE: "live" })).toThrow(/SUPABASE/);
    expect(() =>
      parseServerEnv({
        FLUENTAI_MODE: "live",
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
      }),
    ).toThrow(/ALLOWED_EMAILS/);
  });

  it("normalizes the live allowlist", () => {
    const env = parseServerEnv({
      FLUENTAI_MODE: "live",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
      FLUENTAI_ALLOWED_EMAILS: " Me@Example.com , ,other@example.com",
    });
    expect(getAllowedEmails(env)).toEqual(["me@example.com", "other@example.com"]);
  });

  it("does not echo secret values in error messages", () => {
    try {
      parseServerEnv({ FLUENTAI_MODE: "nope", OPENAI_API_KEY: "sk-secret-value" });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain("sk-secret-value");
    }
  });
});
