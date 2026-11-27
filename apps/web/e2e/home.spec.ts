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
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByText("No todos yet")).toBeVisible();

  await page.getByTestId("todo-input").fill("Buy milk");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByTestId("todo-item")).toHaveCount(1);

  await page.getByTestId("todo-done").check();
  await expect(page.getByTestId("todo-done")).toBeChecked();

  await page.getByTestId("todo-delete").click();
  await expect(page.getByText("No todos yet")).toBeVisible();

  await page.getByTestId("logout").click();
  await expect(page).toHaveURL(/\/login$/);
});
