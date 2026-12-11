import type { z } from "zod";
import { apiError, validationError } from "@/lib/api/errors";
import { getAuthResult } from "@/lib/auth/session";
import type { AuthUser } from "@/lib/auth/types";

export const DEFAULT_MAX_JSON_BYTES = 16 * 1024;

type Ok<T> = { ok: true; value: T };
type Fail = { ok: false; response: Response };

/** API counterpart of requireUser(): returns 401/403 JSON instead of redirecting. */
export async function requireApiUser(): Promise<Ok<AuthUser> | Fail> {
  const result = await getAuthResult();
  if (result.status === "signed_out") {
    return { ok: false, response: apiError("unauthenticated", "Sign in required.") };
  }
  if (result.status === "forbidden") {
    return { ok: false, response: apiError("forbidden", "Account not allowed.") };
  }
  return { ok: true, value: result.user };
}

/** Reads a JSON body with a hard byte cap, then validates it with Zod. */
export async function parseJsonBody<S extends z.ZodType>(
  request: Request,
  schema: S,
  maxBytes = DEFAULT_MAX_JSON_BYTES,
): Promise<Ok<z.infer<S>> | Fail> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) {
    return { ok: false, response: apiError("payload_too_large", `Body exceeds ${maxBytes} bytes.`) };
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    return { ok: false, response: apiError("payload_too_large", `Body exceeds ${maxBytes} bytes.`) };
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, response: apiError("invalid_request", "Body must be valid JSON.") };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return { ok: false, response: validationError(parsed.error) };
  return { ok: true, value: parsed.data };
}
