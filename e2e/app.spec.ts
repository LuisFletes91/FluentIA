import { expect, test, type Page } from "@playwright/test";

const MOCK_EMAIL = "learner@fluentai.test";

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Email").fill(MOCK_EMAIL);
  await page.getByRole("button", { name: "Sign in as mock learner" }).click();
  await expect(page).toHaveURL(/\/home$/);
}

test("health endpoint reports mock mode without secrets", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.ok()).toBe(true);
  expect(await res.json()).toEqual({ ok: true, mode: "mock", paidCallsEnabled: false });
});

test("signed-out visitors are sent to sign-in and API calls get 401", async ({ page, request }) => {
  await page.goto("/home");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "FluentAI" })).toBeVisible();
  await expect(page.getByTestId("mock-banner")).toBeVisible();

  const res = await request.get("/api/profile");
  expect(res.status()).toBe(401);
  expect(await res.json()).toMatchObject({ code: "unauthenticated", retryable: false });
});

test("non-allowlisted emails cannot sign in", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Email").fill("someone@example.com");
  await page.getByRole("button", { name: "Sign in as mock learner" }).click();
  await expect(page.getByRole("status").filter({ hasText: "not allowed" })).toBeVisible();
  await page.goto("/home");
  await expect(page).toHaveURL(/\/$/);
});

test("signed-in learner can navigate every route and sees honest empty states", async ({ page }, testInfo) => {
  await signIn(page);
  await expect(page.getByTestId("account-email")).toContainText(`${MOCK_EMAIL} (mock)`);
  // M1 ships conversation + feedback review; the rest is listed as coming next.
  await expect(page.getByTestId("plan-empty")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Conversation · \d+ min$/ })).toBeVisible();
  await expect(page.getByText("Pronunciation lab (10 min by default) · M3")).toBeVisible();
  await expect(page.getByTestId("mock-banner")).toBeVisible();

  const routes: [string, string][] = [
    ["Conversation", "/practice/conversation"],
    ["Review", "/practice/review"],
    ["Think", "/practice/think"],
    ["Pronunciation", "/practice/pronunciation"],
    ["Listening", "/practice/listening"],
    ["Progress", "/progress"],
    ["Settings", "/settings"],
    ["Home", "/home"],
  ];
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const [label, href] of routes) {
    await nav.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.locator("main h1").first()).toBeVisible();
  }

  await page.goto("/progress");
  if (testInfo.project.name === "desktop") {
    // First project on a fresh server: no sessions exist yet.
    await expect(page.getByTestId("progress-empty")).toContainText("No sessions yet");
  } else {
    // The mock store is shared by the whole run, so the mobile run may already see sessions.
    await expect(page.getByTestId("progress-empty").or(page.getByTestId("session-history"))).toBeVisible();
  }

  await page.goto("/sessions/not-a-uuid");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.goto("/sessions/6a1f0c2e-0001-4000-8000-000000000001");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("settings persist and update the daily target", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await page.getByLabel(/Daily practice/).fill("40");
  await page.getByLabel(/session length/).fill("15");
  await page.getByLabel("Tutor accent").selectOption("en-GB");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel(/Daily practice/)).toHaveValue("40");
  await expect(page.getByLabel(/session length/)).toHaveValue("15");
  await expect(page.getByLabel("Tutor accent")).toHaveValue("en-GB");
  await page.goto("/home");
  await expect(page.getByText("Daily target: 40 minutes")).toBeVisible();

  await page.goto("/settings");
  await page.getByLabel(/Daily practice/).fill("60");
  await page.getByLabel("Tutor accent").selectOption("en-US");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
});

test("sign out ends the session", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/$/);
});

test("layout fits the viewport without horizontal page scroll", async ({ page }) => {
  await signIn(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});
