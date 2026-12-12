import { NextResponse } from "next/server";
import type { ZodError } from "zod";

export type ApiErrorCode =
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "invalid_request"
  | "payload_too_large"
  | "rate_limited"
  | "provider_not_configured"
  | "paid_calls_not_authorized"
  | "conflict"
  | "session_closed"
  | "session_time_limit"
  | "analysis_failed"
  | "provider_error"
  | "internal_error";

export type ApiErrorBody = { code: ApiErrorCode; message: string; retryable: boolean };

const STATUS: Record<ApiErrorCode, number> = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  invalid_request: 400,
  payload_too_large: 413,
  rate_limited: 429,
  provider_not_configured: 503,
  paid_calls_not_authorized: 403,
  conflict: 409,
  session_closed: 409,
  session_time_limit: 409,
  analysis_failed: 502,
  provider_error: 502,
  internal_error: 500,
};

export function apiError(code: ApiErrorCode, message: string, retryable = false) {
  const body: ApiErrorBody = { code, message, retryable };
  return NextResponse.json(body, { status: STATUS[code], headers: { "Cache-Control": "no-store" } });
}

export function validationError(error: ZodError) {
  // Only field paths are returned, never submitted values.
  const fields = [...new Set(error.issues.map((issue) => issue.path.join(".") || "(body)"))];
  return apiError("invalid_request", `Invalid fields: ${fields.join(", ")}`);
}
