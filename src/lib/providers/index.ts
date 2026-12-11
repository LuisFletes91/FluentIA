import "server-only";
import { getServerEnv, type ServerEnv } from "@/lib/env";
import { createLiveProviders } from "@/lib/providers/live";
import { createMockProviders } from "@/lib/providers/mock";
import type { Providers } from "@/lib/providers/types";

export function selectProviders(env: ServerEnv): Providers {
  return env.FLUENTAI_MODE === "mock" ? createMockProviders() : createLiveProviders(env);
}

export function getProviders(): Providers {
  return selectProviders(getServerEnv());
}
