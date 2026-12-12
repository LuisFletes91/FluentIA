import { turnRequest } from "@/lib/contracts/api";
import { parseJsonBody, requireApiUser } from "@/lib/api/request";
import { fromResult, internalError, notFound, validId } from "@/lib/api/session-route";
import { getSessionDeps } from "@/lib/sessions/deps";
import { addTurn } from "@/lib/sessions/service";

// 4000 characters can take up to 16 KB in UTF-8; leave room for the envelope.
const MAX_TURN_BODY_BYTES = 24 * 1024;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!validId(id)) return notFound();
  const body = await parseJsonBody(request, turnRequest, MAX_TURN_BODY_BYTES);
  if (!body.ok) return body.response;
  try {
    // A repeated eventId is not an error: 200 with duplicate:true.
    return fromResult(await addTurn(getSessionDeps(), auth.value, id, body.value), (ack) => ack);
  } catch {
    return internalError();
  }
}
