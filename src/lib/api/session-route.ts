import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api/errors";
import type { Result } from "@/lib/sessions/service";

const NO_STORE = { "Cache-Control": "no-store" };

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

/** Maps a service Result to the standard response shape ({code,message,retryable} on failure). */
export function fromResult<T>(result: Result<T>, map: (value: T) => unknown, status = 200) {
  if (!result.ok) return apiError(result.error.code, result.error.message, result.error.retryable);
  return json(map(result.value), status);
}

/** Non-UUID ids can never match a row: answer 404 like any other unknown session. */
export function validId(value: string): boolean {
  return z.uuid().safeParse(value).success;
}

export const notFound = (what = "Session") => apiError("not_found", `${what} not found.`);

/** Unexpected failures: generic message only, never details (they may contain user text). */
export function internalError() {
  return apiError("internal_error", "Something went wrong. Try again.", true);
}
