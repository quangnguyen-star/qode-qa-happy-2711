import { expect, test, type Page } from "@playwright/test";

async function signUp(page: Page, email: string) {
  await page.goto("/signup");
  await page.getByTestId("email").fill(email);
  await page.getByTestId("password").fill("correct-horse-battery");
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(/\/$/);
}

async function addTodo(page: Page, title: string) {
  await page.getByRole("button", { name: "New todo" }).click();
  await page.getByTestId("todo-input").fill(title);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("button", { name: `Open details for "${title}"` })).toBeVisible();
}

// The List rows carry no Annotate control; annotations are written from a Board card.
test("create, reload, edit and delete a board annotation", async ({ page }) => {
  const title = `Annotate me ${Date.now()}`;
  await signUp(page, `qa+${Date.now()}@example.com`);
  await addTodo(page, title);
  await page.goto("/board");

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

  // The delete is held back for the Undo window, so wait for it to reach the server before reloading.
  const deleted = page.waitForResponse((r) => r.request().method() === "DELETE" && r.url().includes("/api/annotations/"));
  await page.getByRole("button", { name: `Delete annotation for "${title}"` }).click();
  await expect(marker).toHaveCount(0);
  await deleted;
  await page.reload();
  await expect(marker).toHaveCount(0);
});

test("a second user does not see the first user's annotation", async ({ browser }) => {
  const title = `Private ${Date.now()}`;
  const first = await (await browser.newContext()).newPage();
  await signUp(first, `qa+a${Date.now()}@example.com`);
  await addTodo(first, title);
  await first.goto("/board");
  await first.getByRole("button", { name: `Annotate "${title}"` }).click();
  await first.getByLabel(`Annotation text for "${title}"`).fill("secret");
  await first.getByRole("button", { name: `Save annotation for "${title}"` }).click();
  await expect(first.getByRole("button", { name: `Annotation for "${title}"` })).toBeVisible();

  const second = await (await browser.newContext()).newPage();
  await signUp(second, `qa+b${Date.now()}@example.com`);
  await addTodo(second, title);
  await second.goto("/board");
  await expect(second.getByRole("button", { name: `Annotate "${title}"` })).toBeVisible();
  await expect(second.getByRole("button", { name: `Annotation for "${title}"` })).toHaveCount(0);
});
