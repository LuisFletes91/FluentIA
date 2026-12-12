import { requireApiUser } from "@/lib/api/request";
import { fromResult, internalError, notFound, validId } from "@/lib/api/session-route";
import { getSessionDeps } from "@/lib/sessions/deps";
import { issueRealtime } from "@/lib/sessions/service";

/** Issues a short-lived realtime client secret (or the mock config). Never cached. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!validId(id)) return notFound();
  try {
    return fromResult(await issueRealtime(getSessionDeps(), auth.value, id), (config) => config);
  } catch {
    return internalError();
  }
}
