import { flagTurnRequest } from "@/lib/contracts/api";
import { parseJsonBody, requireApiUser } from "@/lib/api/request";
import { fromResult, internalError, notFound, validId } from "@/lib/api/session-route";
import { getSessionDeps } from "@/lib/sessions/deps";
import { flagTurn } from "@/lib/sessions/service";

/** Lets the learner mark a transcript turn as wrongly transcribed (excluded from analysis). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; turnId: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const { id, turnId } = await params;
  if (!validId(id) || !validId(turnId)) return notFound("Turn");
  const body = await parseJsonBody(request, flagTurnRequest, 1024);
  if (!body.ok) return body.response;
  try {
    const result = await flagTurn(getSessionDeps(), auth.value, id, turnId, body.value.flaggedIncorrect);
    return fromResult(result, (turn) => ({ id: turn.id, flaggedIncorrect: turn.flaggedIncorrect }));
  } catch {
    return internalError();
  }
}
