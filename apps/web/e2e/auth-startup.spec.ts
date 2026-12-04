import { type Page, expect, test } from "@playwright/test";

async function signUp(page: Page): Promise<string> {
  const email = `qa+${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.goto("/signup");
  await page.getByTestId("email").fill(email);
  await page.getByTestId("password").fill("correct-horse-battery");
  await page.getByTestId("confirm-password").fill("correct-horse-battery");
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("user-name")).toHaveText(email);
  return email;
}

// On the log-in form already: the account exists, the session does not.
async function signIn(page: Page, email: string) {
  await page.getByTestId("email").fill(email);
  await page.getByTestId("password").fill("correct-horse-battery");
  await page.getByTestId("submit").click();
}

type FrameLog = { __signInFrames: string[] };

test("a reload with a valid session shows the opening state and then the workspace, never a sign-in frame", async ({ page }) => {
  await signUp(page);
  await page.goto("/progress");
  await expect(page.getByTestId("today-collapse")).toBeVisible();

  // From the first paint of the next load, record every sign-in frame that is ever added to the page.
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as FrameLog).__signInFrames = seen;
    new MutationObserver(() => {
      for (const id of ["auth-form-region", "auth-card", "auth-connection"]) {
        if (document.querySelector(`[data-testid="${id}"]`) && !seen.includes(id)) seen.push(id);
      }
    }).observe(document, { childList: true, subtree: true });
  });
  // The session check answers late, so the opening state is on screen long enough to be seen.
  await page.route("**/api/auth/me", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  await page.reload();

  await expect(page.getByTestId("auth-opening")).toHaveText("Opening workspace…");
  await expect(page.getByTestId("auth-card")).toHaveCount(0);
  await expect(page.getByTestId("today-collapse")).toBeVisible();
  await expect(page.getByTestId("auth-shell")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as FrameLog).__signInFrames)).toEqual([]);
  expect(new URL(page.url()).pathname).toBe("/progress");

  // One #main at a time: the workspace's, which takes focus on arrival and is the skip link's target.
  await expect(page.locator("#main")).toHaveCount(1);
  await expect(page.locator("#main")).toBeFocused();
  await expect(page.getByRole("link", { name: "Skip to main content" })).toHaveAttribute("href", "#main");
});

test("a session check that cannot reach the server offers Retry instead of the sign-in form", async ({ page }) => {
  const email = await signUp(page);
  await page.route("**/api/auth/me", (route) => route.abort("failed"));
  await page.reload();

  await expect(page.getByTestId("auth-connection")).toBeVisible();
  await expect(page.getByTestId("auth-retry")).toBeEnabled();
  await expect(page.getByTestId("auth-card")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(/signed out|sign in/i);

  await page.unroute("**/api/auth/me");
  await page.getByTestId("auth-retry").click();
  await expect(page.getByTestId("user-name")).toHaveText(email);
  await expect(page.getByTestId("auth-shell")).toHaveCount(0);
});

test("the workspace fades in over 180ms, and not at all under reduced motion", async ({ page }) => {
  const email = await signUp(page);
  const fade = () =>
    page.locator(".desk").evaluate((desk) => {
      const style = getComputedStyle(desk);
      return { name: style.animationName, duration: style.animationDuration };
    });
  expect(await fade()).toEqual({ name: "desk-enter", duration: "0.18s" });

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.getByTestId("user-name")).toHaveText(email);
  expect((await fade()).name).toBe("none");
});

test("an expired session ends on the page it was on once signed in again", async ({ page, context }) => {
  const email = await signUp(page);

  // The session goes away; the next request the page makes is answered with a 401.
  await context.clearCookies();
  await page.getByRole("link", { name: "Progress" }).click();

  await expect(page).toHaveURL(/\/login\?expired=1&next=%2Fprogress$/);
  await expect(page.getByTestId("session-expired")).toHaveText("Session expired. Log in again.");
  await expect(page.getByTestId("rail")).toHaveCount(0);

  await signIn(page, email);
  await expect(page).toHaveURL(/\/progress$/);
  await expect(page.getByTestId("user-name")).toHaveText(email);
  await expect(page.getByTestId("auth-card")).toHaveCount(0);
});

test("a signed-out visit to a deep link ends on that page after signing in", async ({ page, context }) => {
  const email = await signUp(page);
  await context.clearCookies();

  await page.goto("/board");
  await expect(page).toHaveURL(/\/login\?next=%2Fboard$/);
  await expect(page.getByTestId("session-expired")).toHaveCount(0);
  await expect(page.getByTestId("rail")).toHaveCount(0);

  await signIn(page, email);
  await expect(page).toHaveURL(/\/board$/);
  await expect(page.getByTestId("user-name")).toHaveText(email);
});

test("signing out lands on the sign-in screen with Signed out and nothing of the account in the page", async ({ page }) => {
  const email = await signUp(page);
  await page.getByTestId("logout").click();

  await expect(page).toHaveURL(/\/login\?signedout=1$/);
  await expect(page.getByText("Signed out", { exact: true })).toBeVisible();
  await expect(page.getByTestId("auth-card")).toBeVisible();
  for (const testId of ["user-name", "user-email", "breadcrumb", "rail", "today-collapse"]) {
    await expect(page.getByTestId(testId)).toHaveCount(0);
  }
  await expect(page.locator("body")).not.toContainText(email);
  await expect(page.locator("#main")).toHaveCount(1);
});

test("signed out, the card sits on the lock screen under the clock, above the dock, with the design's copy", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome back");
  await expect(page.getByTestId("submit")).toHaveText("Log in");
  await expect(page.getByTestId("auth-rail")).toBeVisible();
  await expect(page.getByTestId("auth-clock")).toBeVisible();
  await expect(page.getByTestId("lock-dock")).toBeVisible();
  await page.getByRole("link", { name: "Sign up" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Create your account");
  await expect(page.getByTestId("confirm-password")).toBeVisible();
});

test.describe("at 360px", () => {
  test.use({ viewport: { width: 360, height: 640 } });

  for (const path of ["/login", "/signup"]) {
    test(`${path} fits the width with 20px sides, 16px fields and 44px controls`, async ({ page }) => {
      await page.goto(path);
      const surface = page.getByTestId("auth-form-region");
      await expect(surface).toBeVisible();

      const box = await surface.boundingBox();
      expect(box).not.toBeNull();
      expect(box?.x).toBeGreaterThanOrEqual(19.5);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(340.5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

      for (const testId of ["email", "password", "submit"]) {
        const control = await page.getByTestId(testId).boundingBox();
        expect(control, testId).not.toBeNull();
        expect(control?.x, testId).toBeGreaterThanOrEqual(0);
        expect((control?.x ?? 0) + (control?.width ?? 0), testId).toBeLessThanOrEqual(360);
      }
      expect(await page.getByTestId("email").evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
      expect(await page.getByTestId("password").evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
      for (const control of [page.getByTestId("submit"), page.getByRole("button", { name: "Show password" })]) {
        const size = await control.boundingBox();
        expect(size?.height).toBeGreaterThanOrEqual(43.5);
        expect(size?.width).toBeGreaterThanOrEqual(43.5);
      }

      // The lock screen's clock sits above the card, and the dock below it.
      const clock = await page.getByTestId("auth-clock").boundingBox();
      expect((clock?.y ?? 0) + (clock?.height ?? 0)).toBeLessThan(box?.y ?? 0);
      const dock = await page.getByTestId("lock-dock").boundingBox();
      expect(dock?.y ?? 0).toBeGreaterThan((box?.y ?? 0) + (box?.height ?? 0));
    });
  }
});
