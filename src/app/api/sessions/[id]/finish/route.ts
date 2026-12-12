import { finishRequest } from "@/lib/contracts/api";
import { parseJsonBody, requireApiUser } from "@/lib/api/request";
import { fromResult, internalError, notFound, validId } from "@/lib/api/session-route";
import { getSessionDeps } from "@/lib/sessions/deps";
import { finishSession } from "@/lib/sessions/service";

// Analysis runs synchronously (bounded by FLUENTAI_ANALYSIS_TIMEOUT_MS).
export const maxDuration = 120;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!validId(id)) return notFound();
  const body = await parseJsonBody(request, finishRequest, 1024);
  if (!body.ok) return body.response;
  try {
    return fromResult(await finishSession(getSessionDeps(), auth.value, id, body.value), (outcome) => outcome);
  } catch {
    return internalError();
  }
}
