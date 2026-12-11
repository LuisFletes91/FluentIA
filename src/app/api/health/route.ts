import { connection, NextResponse } from "next/server";
import { getServerEnv } from "@/lib/env";

/** Public, secret-free status: which mode the app runs in. */
export async function GET() {
  await connection(); // evaluate per request, not at build time
  const env = getServerEnv();
  return NextResponse.json(
    { ok: true, mode: env.FLUENTAI_MODE, paidCallsEnabled: env.FLUENTAI_ALLOW_PAID_CALLS },
    { headers: { "Cache-Control": "no-store" } },
  );
}
