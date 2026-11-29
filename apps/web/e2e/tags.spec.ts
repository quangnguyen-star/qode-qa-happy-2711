import { expect, test, type Page } from "@playwright/test";

async function addTodo(page: Page, title: string, tags: string) {
  await page.getByRole("button", { name: "New todo" }).click();
  await page.getByTestId("todo-input").fill(title);
  await page.getByTestId("new-todo-tags").fill(tags);
  await page.getByRole("button", { name: "Add", exact: true }).click();
}

test("add, filter, search and remove tags", async ({ page }) => {
  const email = `qa+${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByTestId("email").fill(email);
  await page.getByTestId("password").fill("correct-horse-battery");
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(/\/$/);

  await addTodo(page, "Buy milk", "Home, urgent");
  await expect(page.getByTestId("todo-item")).toHaveCount(1);
  await addTodo(page, "Call bank", "urgent");
  await expect(page.getByTestId("todo-item")).toHaveCount(2);

  await page.reload();
  const milk = page.getByTestId("todo-item").filter({ hasText: "Buy milk" });
  await expect(milk.getByTestId(/^todo-row-tag-/)).toHaveCount(2);

  await page.getByTestId("filters-popover-toggle").click();
  await page.getByTestId("tag-filter").filter({ hasText: "urgent" }).click();
  await expect(page.getByTestId("todo-item")).toHaveCount(2);
  await page.getByTestId("tag-filter").filter({ hasText: "home" }).click();
  await expect(page.getByTestId("todo-item")).toHaveCount(1);

  await page.getByTestId("todo-search").fill("BANK");
  await expect(page.getByText("No todos match")).toBeVisible();

  await page.getByTestId("filters-clear-all").click();
  await expect(page.getByTestId("todo-item")).toHaveCount(2);
  await expect(page.getByTestId("filters-clear-all")).toHaveCount(0);

  await page.getByRole("button", { name: 'Open details for "Buy milk"' }).click();
  const panel = page.getByTestId("todo-panel");
  await panel.getByTestId("todo-tag-input").fill("Later");
  await panel.getByTestId("todo-tag-input").press("Enter");
  await expect(panel.getByTestId("todo-tag")).toHaveCount(3);
  await panel.getByTestId("todo-tag-remove").first().click();
  await expect(panel.getByTestId("todo-tag")).toHaveCount(2);
});
