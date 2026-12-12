import { createSessionRequest } from "@/lib/contracts/api";
import { parseJsonBody, requireApiUser } from "@/lib/api/request";
import { fromResult, internalError } from "@/lib/api/session-route";
import { getProfileRepository } from "@/lib/data/profile-repository";
import { createSession } from "@/lib/sessions/service";
import { getSessionDeps } from "@/lib/sessions/deps";

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const body = await parseJsonBody(request, createSessionRequest, 2 * 1024);
  if (!body.ok) return body.response;
  try {
    let profileMinutes: number | undefined;
    if (body.value.durationMinutes === undefined) {
      profileMinutes = await getProfileRepository()
        .get(auth.value)
        .then((profile) => profile.sessionMinutes)
        .catch(() => undefined);
    }
    const result = await createSession(getSessionDeps(), auth.value, body.value, profileMinutes);
    return fromResult(
      result,
      (session) => ({ id: session.id, status: session.status, durationLimitMinutes: session.durationLimitMinutes }),
      201,
    );
  } catch {
    return internalError();
  }
}
