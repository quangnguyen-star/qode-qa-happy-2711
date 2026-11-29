import { expect, test } from "@playwright/test";

test("open the side panel from a row, edit the title, reload and close with Escape", async ({ page }) => {
  const email = `qa+${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByTestId("email").fill(email);
  await page.getByTestId("password").fill("correct-horse-battery");
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(/\/$/);

  await page.getByRole("button", { name: "New todo" }).click();
  await page.getByTestId("todo-input").fill("Panel todo");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: 'Open details for "Panel todo"' }).click();
  await expect(page).toHaveURL(/\?todo=/);

  const title = page.getByLabel("Title in details");
  await title.fill("Panel todo renamed");
  await title.blur();
  await expect(page.getByRole("button", { name: 'Open details for "Panel todo renamed"' })).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("todo-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/todo=/);
  await expect(page.getByRole("button", { name: 'Open details for "Panel todo renamed"' })).toBeFocused();
});
