import { expect, test } from "@playwright/test";

test("add, edit, sanitize and clear a note", async ({ page }) => {
  const email = `qa+${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByTestId("email").fill(email);
  await page.getByTestId("password").fill("correct-horse-battery");
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(/\/$/);

  await page.getByRole("button", { name: "New todo" }).click();
  await page.getByTestId("todo-input").fill("Plan trip");
  await page.getByTestId("new-todo-note").fill("**bold** and *italic*\n\n- one\n- two");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: 'Open details for "Plan trip"' }).click();

  const note = page.getByTestId("todo-note");
  await expect(note.locator("strong")).toHaveText("bold");
  await expect(note.locator("em")).toHaveText("italic");
  await expect(note.locator("li")).toHaveCount(2);

  // The details panel edits the note in place and saves when the field loses focus.
  const input = page.getByTestId("todo-note-input-details");
  await input.fill("<script>alert(1)</script>[x](javascript:alert(1))");
  await input.blur();
  await expect(page.getByTestId("todo-note")).toBeVisible();
  await expect(page.locator("[data-testid=todo-note] script")).toHaveCount(0);
  await expect(page.locator("[data-testid=todo-note] a[href^='javascript:']")).toHaveCount(0);

  await input.fill("");
  await input.blur();
  await expect(page.getByTestId("todo-note")).toHaveCount(0);
});
