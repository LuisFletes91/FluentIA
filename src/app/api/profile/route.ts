import { NextResponse } from "next/server";
import { apiError } from "@/lib/api/errors";
import { parseJsonBody, requireApiUser } from "@/lib/api/request";
import { isValidTimezone, profileUpdateSchema } from "@/lib/contracts/profile";
import { getProfileRepository } from "@/lib/data/profile-repository";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  try {
    const profile = await getProfileRepository().get(auth.value);
    return NextResponse.json({ profile }, { headers: NO_STORE });
  } catch {
    return apiError("internal_error", "Could not load profile.", true);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const body = await parseJsonBody(request, profileUpdateSchema, 4 * 1024);
  if (!body.ok) return body.response;
  if (body.value.timezone !== undefined && !isValidTimezone(body.value.timezone)) {
    return apiError("invalid_request", "Invalid fields: timezone");
  }
  try {
    const profile = await getProfileRepository().update(auth.value, body.value);
    return NextResponse.json({ profile }, { headers: NO_STORE });
  } catch {
    return apiError("internal_error", "Could not save profile.", true);
  }
}
