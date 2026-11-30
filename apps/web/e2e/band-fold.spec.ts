import { type Locator, type Page, expect, test } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 720 } });

const FRAMES = 30;

async function signUp(page: Page) {
  await page.goto("/signup");
  await page.getByTestId("email").fill(`qa+${Date.now()}@example.com`);
  await page.getByTestId("password").fill("correct-horse-battery");
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("today-collapse")).toHaveAttribute("aria-expanded", "true");
}

const heightOf = (el: Locator) => el.evaluate((node) => node.getBoundingClientRect().height);

// What folding gives back to the page, measured by collapsing the band and opening it again.
async function foldDelta(page: Page): Promise<number> {
  const band = page.getByTestId("today-dashboard");
  const toggle = page.getByTestId("today-collapse");
  const open = await heightOf(band);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  const folded = await heightOf(band);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  return Math.round(open - folded);
}

// Sizes the page so it overflows by exactly this much, whatever the rows on it add up to.
async function setOverflow(page: Page, overflow: number) {
  const reached = await page.locator("#main").evaluate((main, target) => {
    main.style.paddingBottom = "0px";
    const current = main.scrollHeight - main.clientHeight;
    main.style.paddingBottom = `${Math.max(0, target - current)}px`;
    return main.scrollHeight - main.clientHeight;
  }, overflow);
  expect(Math.abs(reached - overflow)).toBeLessThanOrEqual(1);
}

const scrollMainTo = (page: Page, top: number | "bottom") =>
  page.locator("#main").evaluate((main, to) => {
    main.scrollTop = to === "bottom" ? main.scrollHeight : to;
  }, top);

// The Collapse button's aria-expanded on each of the next animation frames: a band that folds and reopens shows as a flip.
function sampleExpanded(page: Page): Promise<string[]> {
  return page.evaluate(
    (count) =>
      new Promise<string[]>((resolve) => {
        const seen: string[] = [];
        const tick = () => {
          seen.push(document.querySelector('[data-testid="today-collapse"]')?.getAttribute("aria-expanded") ?? "missing");
          if (seen.length === count) resolve(seen);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    FRAMES,
  );
}

const flips = (samples: string[]) => samples.filter((value, i) => i > 0 && value !== samples[i - 1]).length;

test("a page that cannot keep scrolling once the band is folded leaves the band open", async ({ page }) => {
  await signUp(page);
  const delta = await foldDelta(page);
  expect(delta).toBeGreaterThan(100);

  // The logged case: overflow 230 against a delta of 257. Folding would clamp the page back to the top and reopen it.
  await setOverflow(page, delta - 27);
  for (const top of [60, 150, "bottom"] as const) {
    await scrollMainTo(page, top);
    expect(await sampleExpanded(page)).toEqual(Array<string>(FRAMES).fill("true"));
  }
  await expect(page.getByTestId("today-collapse")).toHaveAttribute("aria-expanded", "true");
});

test("on a tall page the band folds once on the way down and opens once at the top", async ({ page }) => {
  await signUp(page);
  const delta = await foldDelta(page);
  await setOverflow(page, delta + 400);

  await scrollMainTo(page, 100);
  const down = await sampleExpanded(page);
  expect(down[down.length - 1]).toBe("false");
  expect(flips(down)).toBeLessThanOrEqual(1);

  await scrollMainTo(page, "bottom");
  expect(await sampleExpanded(page)).toEqual(Array<string>(FRAMES).fill("false"));

  await scrollMainTo(page, 0);
  const up = await sampleExpanded(page);
  expect(up[up.length - 1]).toBe("true");
  expect(flips(up)).toBeLessThanOrEqual(1);
});
