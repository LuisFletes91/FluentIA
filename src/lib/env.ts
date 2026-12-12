import { z } from "zod";

/**
 * Server-side environment parsing. Never import this module from a Client
 * Component: it reads server-only variables.
 *
 * FLUENTAI_MODE
 *  - "mock" (default): no Supabase, no AI providers. Auth, profile storage and
 *    AI providers are simulated and every screen shows a MOCK MODE banner.
 *  - "live": Supabase Auth + Postgres are required. AI providers stay disabled
 *    unless FLUENTAI_ALLOW_PAID_CALLS=true (paid calls need explicit consent).
 */
const emailList = z
  .string()
  .default("")
  .transform((value) =>
    value
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email.length > 0),
  );

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  FLUENTAI_MODE: z.enum(["mock", "live"]).default("mock"),
  FLUENTAI_ALLOWED_EMAILS: emailList,
  FLUENTAI_MOCK_USER_EMAIL: z.email().default("learner@fluentai.test"),
  /** Local-only escape hatch so `npm run build:mock` can verify a production build. */
  FLUENTAI_ALLOW_MOCK_IN_PRODUCTION_BUILD: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  FLUENTAI_ALLOW_PAID_CALLS: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),
  OPENAI_API_KEY: z.string().min(1).optional(),
  OPENAI_REALTIME_MODEL: z.string().min(1).optional(),
  OPENAI_ANALYSIS_MODEL: z.string().min(1).optional(),
  OPENAI_TRANSCRIPTION_MODEL: z.string().min(1).optional(),
  OPENAI_REALTIME_VOICE: z.string().min(1).default("marin"),
  /** Server-side limits (SPEC F10). Enforced on the server, never only on the client. */
  FLUENTAI_MAX_DAILY_SESSIONS: z.coerce.number().int().min(1).max(100).default(3),
  FLUENTAI_SESSION_DEFAULT_MINUTES: z.coerce.number().int().min(5).max(30).default(20),
  FLUENTAI_MAX_REALTIME_SECRETS_PER_HOUR: z.coerce.number().int().min(1).max(100).default(5),
  FLUENTAI_ANALYSIS_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300_000).default(60_000),
  AZURE_SPEECH_KEY: z.string().min(1).optional(),
  AZURE_SPEECH_REGION: z.string().min(1).optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export class EnvConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvConfigError";
  }
}

/** Empty strings in .env files mean "unset". */
function normalize(source: Record<string, string | undefined>) {
  return Object.fromEntries(
    Object.entries(source).map(([key, value]) => [key, value === "" ? undefined : value]),
  );
}

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(normalize(source));
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new EnvConfigError(`Invalid environment configuration: ${fields}`);
  }
  const env = result.data;

  if (env.FLUENTAI_MODE === "mock" && env.NODE_ENV === "production" && !env.FLUENTAI_ALLOW_MOCK_IN_PRODUCTION_BUILD) {
    throw new EnvConfigError(
      "FLUENTAI_MODE=mock is not allowed in production builds. Use live mode with Supabase.",
    );
  }
  if (env.FLUENTAI_MODE === "live") {
    if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
      throw new EnvConfigError(
        "FLUENTAI_MODE=live requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
      );
    }
    if (env.FLUENTAI_ALLOWED_EMAILS.length === 0) {
      throw new EnvConfigError("FLUENTAI_MODE=live requires FLUENTAI_ALLOWED_EMAILS (private allowlist).");
    }
  }
  return env;
}

let cached: ServerEnv | undefined;

export function getServerEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}

export function isMockMode(): boolean {
  return getServerEnv().FLUENTAI_MODE === "mock";
}

/** Allowlist used for sign-in. In mock mode only the mock learner is allowed. */
export function getAllowedEmails(env: ServerEnv = getServerEnv()): string[] {
  return env.FLUENTAI_MODE === "mock"
    ? [env.FLUENTAI_MOCK_USER_EMAIL.toLowerCase()]
    : env.FLUENTAI_ALLOWED_EMAILS;
}
