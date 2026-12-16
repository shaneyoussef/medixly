import { expect, test } from "@playwright/test";

test.describe("turning a guest session into an account", () => {
  test("is not reachable without a session", async ({ page }) => {
    await page.goto("/account/upgrade");
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test("the code step is not reachable without a session either", async ({ page }) => {
    await page.goto("/account/upgrade/verify");
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test("the account screen offers sign-in when nobody is signed in", async ({ page }) => {
    await page.goto("/account");
    await expect(page.getByTestId("start-upgrade")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /sign in to medixly/i })).toBeVisible();
  });
});
