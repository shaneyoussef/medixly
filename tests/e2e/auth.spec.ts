import { expect, test } from "@playwright/test";

/**
 * These run against a build with no Supabase configured, which is exactly the
 * state that must never look like a successful sign-in.
 */
test.describe("signing in", () => {
  test("asks for one thing: an email or a mobile number", async ({ page }) => {
    await page.goto("/sign-in");

    await expect(page.getByTestId("field-identifier")).toBeVisible();
    // No passwords exist anywhere in Medixly.
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    await expect(page.getByText(/medixly has no passwords/i)).toBeVisible();
  });

  test("is the same screen for a new patient and a returning one", async ({ page }) => {
    await page.goto("/sign-in");
    // Nothing on the page separates joining from returning, so the screen
    // cannot reveal whether an address is already a patient here.
    await expect(page.getByText(/new here\? this is also how you join/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /create an account/i })).toHaveCount(0);
  });

  test("says plainly that sign-in is not connected yet", async ({ page }) => {
    await page.goto("/sign-in");
    await expect(page.getByTestId("auth-not-configured")).toContainText(
      /sign-in is not connected yet/i,
    );
  });

  test("validates the identifier before sending anything", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByTestId("field-identifier").fill("555");
    await page.getByTestId("submit-identifier").click();

    await expect(page.getByTestId("error-identifier")).toContainText(
      /valid email address or mobile number/i,
    );
  });

  test("never reports success when no account service is configured", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByTestId("field-identifier").fill("613 555 0100");
    await page.getByTestId("submit-identifier").click();

    await expect(page.getByTestId("form-error")).toContainText(/not connected yet/i);
    // Still on the sign-in page: no code sent, no session, no false success.
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("accepts an email address too, and still never fakes it", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByTestId("field-identifier").fill("patient@example.com");
    await page.getByTestId("submit-identifier").click();

    await expect(page.getByTestId("form-error")).toContainText(/not connected yet/i);
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("sends someone with no code in flight back to the identifier step", async ({ page }) => {
    await page.goto("/sign-in/code");
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("the completion step is not reachable signed out", async ({ page }) => {
    await page.goto("/sign-in/complete");
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("offers Google and guest access — no Apple — and none of them fakes success", async ({
    page,
  }) => {
    await page.goto("/sign-in");

    await expect(page.getByTestId("google-sign-in")).toBeVisible();
    await expect(page.getByTestId("apple-sign-in")).toHaveCount(0);
    // The passkey button hides itself when the account service is absent.
    await expect(page.getByTestId("passkey-sign-in")).toHaveCount(0);

    await page.getByTestId("guest-sign-in").click();
    await expect(page.getByTestId("form-error").last()).toContainText(/not connected yet/i);
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("the menu offers sign-in when nobody is signed in", async ({ page }) => {
    await page.goto("/chat");
    await page.getByRole("button", { name: /open menu/i }).click();
    await page.getByTestId("menu-sign-in").click();
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test("the old sign-up address no longer exists", async ({ page }) => {
    const response = await page.goto("/sign-up");
    expect(response?.status()).toBe(404);
  });
});
