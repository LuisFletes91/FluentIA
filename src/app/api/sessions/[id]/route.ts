import { requireApiUser } from "@/lib/api/request";
import { fromResult, internalError, notFound, validId } from "@/lib/api/session-route";
import { getSessionDeps } from "@/lib/sessions/deps";
import { getDetail } from "@/lib/sessions/service";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!validId(id)) return notFound();
  try {
    return fromResult(await getDetail(getSessionDeps(), auth.value, id), (detail) => detail);
  } catch {
    return internalError();
  }
}
