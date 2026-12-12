import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ComingSoon } from "@/components/coming-soon";

async function SessionReport({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  return <ComingSoon title="Session report" milestone="M1" description="Session transcripts and feedback reports arrive in M1." />;
}

export default function SessionReportPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="text-muted">Loading report…</p>}>
      <SessionReport params={params} />
    </Suspense>
  );
}
