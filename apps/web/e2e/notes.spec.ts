import { expect, test } from "@playwright/test";

test("add, edit and clear a description, and render a comment's Markdown safely", async ({ page }) => {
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
  const note = page.getByLabel('Description for "Plan trip" in details');
  await expect(note).toHaveValue("**bold** and *italic*\n\n- one\n- two");

  const saved = () => page.waitForResponse((r) => r.request().method() === "PATCH" && r.url().includes("/api/todos/"));
  let response = saved();
  await note.fill("second draft");
  await note.blur();
  await response;
  await page.reload();
  await expect(note).toHaveValue("second draft");

  response = saved();
  await note.fill("");
  await note.blur();
  await response;
  await page.reload();
  await expect(note).toHaveValue("");

  await page.getByTestId("thread-composer-input").fill("**bold** <script>alert(1)</script> [x](javascript:alert(1))");
  await page.getByTestId("thread-composer-post").click();
  const comment = page.getByTestId("todo-thread").getByTestId("todo-note");
  await expect(comment.locator("strong")).toHaveText("bold");
  await expect(page.locator("[data-testid=todo-note] script")).toHaveCount(0);
  await expect(page.locator("[data-testid=todo-note] a[href^='javascript:']")).toHaveCount(0);
});
