import { type Page, expect, test } from "@playwright/test";

const ROUTES = ["/", "/board", "/timeline", "/progress", "/settings", "/workflow", "/profile", "/help"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844, floor: 44 },
  { name: "desktop", width: 1280, height: 800, floor: 24 },
];

const INTERACTIVE =
  'button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="checkbox"], [role="switch"], a[href]';

async function signUp(page: Page) {
  await page.goto("/signup");
  await page.getByTestId("email").fill(`qa+${Date.now()}@example.com`);
  await page.getByTestId("password").fill("correct-horse-battery");
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(/\/$/);
}

// Returns a description of every visible interactive element below the floor.
// Inline links in running text are exempt; controls with their own pseudo-element
// hit area (data-hit-area) are measured through that pseudo-element instead.
async function undersized(page: Page, floor: number) {
  return page.evaluate(
    ({ selector, min }) => {
      const failures: string[] = [];
      for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        if (style.visibility === "hidden" || style.display === "none") continue;
        if (rect.width <= 1 || rect.height <= 1) continue;
        if (el.tagName === "A" && el.closest("p, dd, figcaption, summary")) continue;
        let width = rect.width;
        let height = rect.height;
        if (el.hasAttribute("data-hit-area")) {
          const after = getComputedStyle(el, "::after");
          width = Math.max(width, Number.parseFloat(after.width) || 0);
          height = Math.max(height, Number.parseFloat(after.height) || 0);
        }
        if (width < min - 0.5 || height < min - 0.5) {
          const label = el.getAttribute("data-testid") ?? el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30);
          failures.push(`${el.tagName.toLowerCase()} "${label}" is ${Math.round(width)}x${Math.round(height)}`);
        }
      }
      return failures;
    },
    { selector: INTERACTIVE, min: floor },
  );
}

for (const vp of VIEWPORTS) {
  test(`every interactive element is at least ${vp.floor}px at ${vp.width}px wide`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await signUp(page);
    for (const route of ROUTES) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      expect(await undersized(page, vp.floor), `${vp.name} ${route}`).toEqual([]);
    }
  });
}
