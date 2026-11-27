import { expect, test } from "@playwright/test";

test("add, filter, search and remove tags", async ({ page }) => {
  const email = `qa+${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByTestId("email").fill(email);
  await page.getByTestId("password").fill("correct-horse-battery");
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(/\/$/);

  await page.getByTestId("todo-input").fill("Buy milk");
  await page.getByTestId("new-todo-tags").fill("Home, urgent");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("todo-item")).toHaveCount(1);
  await page.getByTestId("todo-input").fill("Call bank");
  await page.getByTestId("new-todo-tags").fill("urgent");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("todo-item")).toHaveCount(2);

  await page.reload();
  const milk = page.getByTestId("todo-item").filter({ hasText: "Buy milk" });
  await expect(milk.getByTestId("todo-tag")).toHaveCount(2);

  await page.getByTestId("tag-filter").filter({ hasText: "urgent" }).click();
  await expect(page.getByTestId("todo-item")).toHaveCount(2);
  await page.getByTestId("tag-filter").filter({ hasText: "home" }).click();
  await expect(page.getByTestId("todo-item")).toHaveCount(1);

  await page.getByTestId("todo-search").fill("BANK");
  await expect(page.getByText("No todos match")).toBeVisible();

  await page.getByTestId("filters-clear").click();
  await expect(page.getByTestId("todo-item")).toHaveCount(2);
  await expect(page.getByTestId("filters-clear")).toHaveCount(0);

  await milk.getByTestId("todo-tag-input").fill("Later");
  await milk.getByTestId("todo-tag-input").press("Enter");
  await expect(milk.getByTestId("todo-tag")).toHaveCount(3);
  await milk.getByTestId("todo-tag-remove").first().click();
  await expect(milk.getByTestId("todo-tag")).toHaveCount(2);
});
