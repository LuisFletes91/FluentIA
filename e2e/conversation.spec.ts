import { expect, test, type Page } from "@playwright/test";

const MOCK_EMAIL = "learner@fluentai.test";
const SLOW = { timeout: 30_000 };

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Email").fill(MOCK_EMAIL);
  await page.getByRole("button", { name: "Sign in as mock learner" }).click();
  await expect(page).toHaveURL(/\/home$/);
}

async function openSession(page: Page, query = "") {
  await page.goto(`/practice/conversation${query}`);
  const cards = page.getByTestId("scenario-card");
  await expect(cards.first()).toContainText("Weekend plans"); // casual first
  await page.getByRole("button", { name: "Start Weekend plans" }).click();
  await expect(page.getByTestId("session-phase")).toHaveAttribute("data-phase", "idle");
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test("mock voice loop: scenario -> conversation -> report -> flag -> history", async ({ page }) => {
  await signIn(page);
  await openSession(page);
  await expect(page.getByTestId("mock-voice-label")).toContainText("MOCK DATA");

  await page.getByRole("button", { name: "Start mock conversation" }).click();
  await expect(page.getByTestId("session-phase")).toHaveAttribute("data-phase", "active", SLOW);
  await expect(page.getByTestId("mic-status")).toContainText("mock");
  await expect(page.getByTestId("session-timer")).toContainText(/Time left: \d+:\d{2}/); // a visible countdown
  await expectNoHorizontalScroll(page);

  // Live captions, then final turns. The duplicated learner event must not duplicate the turn.
  await expect(page.getByTestId("caption-turn")).toHaveCount(4, SLOW);
  await expect(page.getByTestId("captions")).toContainText("I go to the beach with my family");
  await expect(page.getByTestId("session-controls")).toBeInViewport();

  const mute = page.getByRole("button", { name: "Mute" });
  await mute.click();
  await expect(page.getByRole("button", { name: "Unmute" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Unmute" }).click();

  await page.getByRole("button", { name: "End session" }).click();
  await expect(page).toHaveURL(/\/sessions\/[0-9a-f-]{36}$/, SLOW);
  await expect(page.getByRole("heading", { name: "Session report" })).toBeVisible();
  await expect(page.getByTestId("report-mock-label")).toContainText("MOCK DATA");
  await expect(page.getByTestId("transcript-incomplete")).toHaveCount(0);

  // Structured report built from the real turns of this session.
  await expect(page.getByTestId("transcript-turn")).toHaveCount(4);
  const correction = page.getByTestId("correction");
  await expect(correction).toHaveCount(1);
  await expect(correction).toContainText("I go to the beach");
  await expect(correction).toContainText("I went to the beach");
  await expect(page.getByTestId("strength")).toHaveCount(1);
  await expect(page.getByTestId("chunk").first()).toBeVisible();
  await expect(page.getByTestId("pronunciation-status")).toContainText("Not evaluated");
  await expectNoHorizontalScroll(page);

  // Flag a transcript turn.
  const firstUserTurn = page.getByTestId("transcript-turn").filter({ hasText: "I go to the beach" });
  await firstUserTurn.getByRole("button", { name: "Flag as wrong transcript" }).click();
  await expect(firstUserTurn).toHaveAttribute("data-flagged", "true");
  await expect(firstUserTurn).toContainText("excluded from analysis");
  await page.reload();
  await expect(page.getByTestId("transcript-turn").filter({ hasText: "I go to the beach" })).toHaveAttribute("data-flagged", "true");

  // History.
  const sessionUrl = page.url();
  await page.goto("/progress");
  await expect(page.getByTestId("session-history")).toBeVisible();
  const link = page.getByTestId("session-link").first();
  await expect(link).toContainText("Weekend plans");
  await expect(link).toContainText("MOCK");
  await link.click();
  await expect(page).toHaveURL(sessionUrl);
});

test("denied microphone shows a clear message and can be retried", async ({ page }) => {
  await signIn(page);
  await openSession(page, "?mock_mic=denied");
  await page.getByRole("button", { name: "Start mock conversation" }).click();

  const error = page.getByTestId("session-error");
  await expect(error).toBeVisible();
  await expect(error).toHaveAttribute("data-kind", "mic_denied");
  await expect(error).toContainText("Microphone access was denied");
  await expect(page.getByTestId("mic-status")).toContainText("blocked");

  await error.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("session-phase")).toHaveAttribute("data-phase", "active", SLOW);
  await expect(page.getByTestId("session-error")).toHaveCount(0);
  await page.getByRole("button", { name: "End session" }).click();
  await expect(page).toHaveURL(/\/sessions\//, SLOW);
});

test("a dropped connection offers to end and analyze what was captured", async ({ page }) => {
  await signIn(page);
  await openSession(page, "?mock_drop=2");
  await page.getByRole("button", { name: "Start mock conversation" }).click();

  const error = page.getByTestId("session-error");
  await expect(error).toHaveAttribute("data-kind", "connection", SLOW);
  await expect(error).toContainText("Connection lost");
  await error.getByRole("button", { name: "End and analyze what we have" }).click();

  await expect(page).toHaveURL(/\/sessions\//, SLOW);
  await expect(page.getByTestId("transcript-incomplete")).toBeVisible();
  await expect(page.getByTestId("transcript-turn")).toHaveCount(2);
  await expect(page.getByTestId("report")).toBeVisible();
});

test("reconnecting after a drop does not duplicate turns", async ({ page }) => {
  await signIn(page);
  await openSession(page, "?mock_drop=2");
  await page.getByRole("button", { name: "Start mock conversation" }).click();
  await expect(page.getByTestId("session-error")).toHaveAttribute("data-kind", "connection", SLOW);

  await page.getByRole("button", { name: "Reconnect" }).click();
  await expect(page.getByTestId("session-phase")).toHaveAttribute("data-phase", "active", SLOW);
  await expect(page.getByTestId("caption-turn")).toHaveCount(4, SLOW);
  await page.getByRole("button", { name: "End session" }).click();

  await expect(page).toHaveURL(/\/sessions\//, SLOW);
  await expect(page.getByTestId("transcript-turn")).toHaveCount(4);
  // The connection dropped once, so the transcript is honestly marked incomplete.
  await expect(page.getByTestId("transcript-incomplete")).toBeVisible();
});

test("session API rejects other users' ids and unauthenticated calls", async ({ page, request }) => {
  const anonymous = await request.post("/api/sessions", { data: {} });
  expect(anonymous.status()).toBe(401);

  await signIn(page);
  const unknown = await page.request.get("/api/sessions/6a1f0c2e-0001-4000-8000-0000000000ff");
  expect(unknown.status()).toBe(404);
  const think = await page.request.post("/api/sessions", {
    data: { scenarioId: "6a1f0c2e-0001-4000-8000-000000000001", mode: "think" },
  });
  expect(think.status()).toBe(400);
});
