import "server-only";
import { getSessionRepository } from "@/lib/data/session-repository";
import { getServerEnv } from "@/lib/env";
import { getProviders } from "@/lib/providers";
import type { SessionDeps } from "@/lib/sessions/service";

export function getSessionDeps(): SessionDeps {
  return { repo: getSessionRepository(), providers: getProviders(), env: getServerEnv() };
}
