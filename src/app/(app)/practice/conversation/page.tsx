import { Suspense } from "react";
import { ConversationLauncher } from "@/components/conversation/conversation-launcher";
import { isMockMode } from "@/lib/env";
import { scenariosInPracticeOrder } from "@/lib/learning/scenarios";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Launcher({ searchParams }: { searchParams: SearchParams }) {
  const mock = isMockMode();
  const params = await searchParams;
  // Test hooks, honored in mock mode only: ?mock_mic=denied and ?mock_drop=<turns>.
  const mockMicDenied = mock && params.mock_mic === "denied";
  const drop = mock && typeof params.mock_drop === "string" ? Number.parseInt(params.mock_drop, 10) : Number.NaN;
  return (
    <ConversationLauncher
      scenarios={scenariosInPracticeOrder()}
      mock={mock}
      mockMicDenied={mockMicDenied}
      mockDropAfter={Number.isInteger(drop) && drop > 0 ? drop : undefined}
    />
  );
}

export default function ConversationPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<p className="text-muted">Loading scenarios…</p>}>
      <Launcher searchParams={searchParams} />
    </Suspense>
  );
}
