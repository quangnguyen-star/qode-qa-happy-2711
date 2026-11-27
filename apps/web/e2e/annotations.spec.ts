import { expect, test, type Page } from "@playwright/test";

async function signUp(page: Page, email: string) {
  await page.goto("/signup");
  await page.getByTestId("email").fill(email);
  await page.getByTestId("password").fill("correct-horse-battery");
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(/\/$/);
}

test("create, reload, edit and delete a list annotation", async ({ page }) => {
  const title = `Annotate me ${Date.now()}`;
  await signUp(page, `qa+${Date.now()}@example.com`);
  await page.getByTestId("todo-input").fill(title);
  await page.getByRole("button", { name: "Add", exact: true }).click();

  await page.getByRole("button", { name: `Annotate "${title}"` }).click();
  await page.getByLabel(`Annotation text for "${title}"`).fill("first thought");
  await page.getByRole("button", { name: `Save annotation for "${title}"` }).click();
  const marker = page.getByRole("button", { name: `Annotation for "${title}"` });
  await expect(marker).toBeVisible();

  await page.reload();
  await expect(marker).toBeVisible();
  await marker.click();
  await expect(page.getByTestId("annotation-note")).toContainText("first thought");

  await page.getByRole("button", { name: `Edit annotation for "${title}"` }).click();
  await page.getByLabel(`Annotation text for "${title}"`).fill("second thought");
  await page.getByRole("button", { name: `Save annotation for "${title}"` }).click();
  await marker.click();
  await expect(page.getByTestId("annotation-note")).toContainText("second thought");

  await page.goto("/board");
  await expect(page.getByRole("button", { name: `Annotate "${title}"` })).toBeVisible();
  await expect(page.getByRole("button", { name: `Annotation for "${title}"` })).toHaveCount(0);

  await page.goto("/");
  await marker.click();
  await page.getByRole("button", { name: `Delete annotation for "${title}"` }).click();
  await expect(marker).toHaveCount(0);
  await page.reload();
  await expect(marker).toHaveCount(0);
});

test("a second user does not see the first user's annotation", async ({ browser }) => {
  const title = `Private ${Date.now()}`;
  const first = await (await browser.newContext()).newPage();
  await signUp(first, `qa+a${Date.now()}@example.com`);
  await first.getByTestId("todo-input").fill(title);
  await first.getByRole("button", { name: "Add", exact: true }).click();
  await first.getByRole("button", { name: `Annotate "${title}"` }).click();
  await first.getByLabel(`Annotation text for "${title}"`).fill("secret");
  await first.getByRole("button", { name: `Save annotation for "${title}"` }).click();
  await expect(first.getByRole("button", { name: `Annotation for "${title}"` })).toBeVisible();

  const second = await (await browser.newContext()).newPage();
  await signUp(second, `qa+b${Date.now()}@example.com`);
  await second.getByTestId("todo-input").fill(title);
  await second.getByRole("button", { name: "Add", exact: true }).click();
  await expect(second.getByRole("button", { name: `Annotate "${title}"` })).toBeVisible();
  await expect(second.getByRole("button", { name: `Annotation for "${title}"` })).toHaveCount(0);
});
