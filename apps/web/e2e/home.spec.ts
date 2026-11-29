import { expect, test } from "@playwright/test";

test("unauthenticated visitors are sent to the login page", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel("Email")).toBeVisible();
});

test("signup, add, toggle, delete and sign out", async ({ page }) => {
  const email = `qa+${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByTestId("email").fill(email);
  await page.getByTestId("password").fill("correct-horse-battery");
  await page.getByTestId("submit").click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "Todos" })).toBeVisible();
  await expect(page.getByText("No todos yet")).toBeVisible();

  await page.getByRole("button", { name: "New todo" }).click();
  await page.getByTestId("todo-input").fill("Buy milk");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("todo-item")).toHaveCount(1);

  // Done todos are hidden by default; Show done keeps the ticked row on screen to assert on.
  await page.getByTestId("show-done-toggle").click();
  await page.getByTestId("todo-done").check();
  await expect(page.getByTestId("todo-done")).toBeChecked();

  await page.getByTestId("todo-delete").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No todos yet")).toBeVisible();

  await page.getByTestId("logout").click();
  await expect(page).toHaveURL(/\/login$/);
});

test("set, clear and highlight due dates", async ({ page }) => {
  const email = `qa+${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByTestId("email").fill(email);
  await page.getByTestId("password").fill("correct-horse-battery");
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(/\/$/);

  await page.getByRole("button", { name: "New todo" }).click();
  await page.getByTestId("todo-input").fill("Pay rent");
  await page.getByTestId("new-todo-due-date").fill("2000-01-01");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("due-chip")).toContainText("overdue");
  await expect(page.getByTestId("todo-overdue")).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("todo-overdue")).toBeVisible();

  await page.getByRole("button", { name: 'Open details for "Pay rent"' }).click();
  const end = page.getByTestId("planning-end-details");
  await expect(end).toHaveValue("2000-01-01");

  await end.fill("2999-12-31");
  await expect(page.getByTestId("todo-overdue")).toHaveCount(0);
  await expect(end).toHaveValue("2999-12-31");

  await end.fill("");
  await expect(end).toHaveValue("");
  await expect(page.getByTestId("due-chip")).toHaveCount(0);
});
