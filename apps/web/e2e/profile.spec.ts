import { expect, test } from "@playwright/test";

test("signed-out /profile lands on the login page", async ({ page }) => {
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login$/);
});

test("set a display name, see it in the header, keep it across reload, clear on sign out", async ({
  page,
}) => {
  const email = `qa+${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByTestId("email").fill(email);
  await page.getByTestId("password").fill("correct-horse-battery");
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("user-name")).toHaveText(email);

  await page.getByRole("link", { name: "Profile" }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByTestId("profile-email")).toHaveText(email);
  await expect(page.getByLabel("Display name")).toHaveValue("");

  await page.getByTestId("profile-display-name").fill("   ");
  await page.getByTestId("profile-save").click();
  await expect(page.getByRole("alert")).toHaveText("Enter a display name of 1–50 characters");
  await expect(page.getByTestId("user-name")).toHaveText(email);

  await page.getByTestId("profile-display-name").fill("Ada Lovelace");
  await page.getByTestId("profile-save").click();
  await expect(page.getByTestId("user-name")).toHaveText("Ada Lovelace");
  await expect(page.getByTestId("user-email")).toHaveText(email);

  await page.reload();
  await expect(page.getByTestId("user-name")).toHaveText("Ada Lovelace");
  await expect(page.getByTestId("profile-display-name")).toHaveValue("Ada Lovelace");

  await page.getByTestId("logout").click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId("user-name")).toHaveCount(0);
});
