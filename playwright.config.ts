import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
// Set PLAYWRIGHT_CHANNEL=chrome to use an installed Google Chrome instead of
// the Playwright-managed Chromium (npx playwright install chromium).
const channel = process.env.PLAYWRIGHT_CHANNEL;
// Optional: use a specific Chromium binary (e.g. in containers whose browser build differs from this
// Playwright version). PLAYWRIGHT_NO_SANDBOX=1 is only for root-run CI/containers.
const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
const launchOptions = {
  ...(executablePath ? { executablePath } : {}),
  ...(process.env.PLAYWRIGHT_NO_SANDBOX ? { args: ["--no-sandbox"] } : {}),
};

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", channel, launchOptions },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel } },
    { name: "mobile", use: { ...devices["Pixel 7"], channel } },
  ],
  webServer: {
    // E2E always runs in mock mode: no Supabase and no paid providers.
    command: `npx next dev --port ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    // Generous limits: the E2E suite creates many sessions in one server process.
    env: {
      FLUENTAI_MODE: "mock",
      FLUENTAI_ALLOW_PAID_CALLS: "false",
      FLUENTAI_MAX_DAILY_SESSIONS: "100",
      FLUENTAI_MAX_REALTIME_SECRETS_PER_HOUR: "100",
    },
  },
});
