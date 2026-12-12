import { requireApiUser } from "@/lib/api/request";
import { fromResult, internalError, notFound, validId } from "@/lib/api/session-route";
import { getSessionDeps } from "@/lib/sessions/deps";
import { analyzeSession } from "@/lib/sessions/service";

export const maxDuration = 120;

/** Idempotent retry: returns the existing report, or re-runs a failed analysis. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!validId(id)) return notFound();
  try {
    return fromResult(await analyzeSession(getSessionDeps(), auth.value, id), (outcome) => outcome);
  } catch {
    return internalError();
  }
}
