import { expect, test } from "@playwright/test";

/** The public homepage: a static page in public/landing, served at "/". */
test.describe("the website", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("opens with the headline and leads into the patient app", async ({ page }) => {
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      /no waiting\. no hold music\.\s*just message\s*your pharmacist\./i,
    );
    for (const link of await page.getByRole("link", { name: /message a pharmacist/i }).all()) {
      await expect(link).toHaveAttribute("href", "/chat");
    }
    await expect(page.getByRole("link", { name: "Pharmacy staff" })).toHaveAttribute("href", "/staff");
  });

  test("opens the app and the sign-in page from the top of a phone screen", async ({ page }) => {
    const top = page.getByRole("banner");
    await expect(top.getByRole("link", { name: "Sign in" })).toBeInViewport({ ratio: 1 });
    await expect(top.getByRole("link", { name: "Open the app" })).toBeInViewport({ ratio: 1 });

    await top.getByRole("link", { name: "Open the app" }).click();
    await expect(page).toHaveURL(/\/chat$/);
    await expect(page.getByTestId("chat-shell")).toBeVisible();

    await page.goBack();
    await top.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("never shows an unfinished blank or scrolls sideways", async ({ page }) => {
    await expect(page.locator("body")).not.toContainText("[");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

  test("carries a typed message into the chat, never through the web address", async ({ page }) => {
    const addresses: string[] = [];
    page.on("request", (request) => addresses.push(request.url()));

    // Nothing typed yet: Send only puts the cursor in the box.
    const box = page.getByRole("textbox", { name: "Ask your pharmacist" });
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(box).toBeFocused();
    await expect(page).toHaveURL(/\/$/);

    await box.fill("Can I take ibuprofen with food?");
    await box.press("Enter");
    await expect(page).toHaveURL(/\/chat$/);
    await expect(page.getByTestId("chat-shell")).toContainText("Can I take ibuprofen with food?");
    expect(addresses.filter((address) => /ibuprofen/i.test(address))).toEqual([]);

    // It is sent once: opening the chat again doesn't send it again.
    expect(await page.evaluate(() => sessionStorage.getItem("medixly.websiteMessage"))).toBeNull();
  });

  test("opens one service at a time and keeps the tapped row in place", async ({ page }) => {
    const services = page.locator(".picks details");
    await expect(services).toHaveCount(5);
    await expect(services.nth(0)).toHaveAttribute("open", "");

    const vaccine = page.locator(".picks summary", { hasText: "Book a vaccine" });
    await vaccine.scrollIntoViewIfNeeded();
    const before = (await vaccine.boundingBox())!.y;
    await vaccine.click();
    await expect(page.locator(".picks details[open]")).toHaveCount(1);
    await expect(services.nth(4)).toHaveAttribute("open", "");
    expect(Math.abs((await vaccine.boundingBox())!.y - before)).toBeLessThan(2);

    await vaccine.click();
    await expect(page.locator(".picks details[open]")).toHaveCount(0);
  });

  for (const [row, bubble, card] of [
    ["Refill a prescription", "I’d like to refill a prescription", "Refill prescription"],
    ["Switch pharmacies", "I’d like to switch to your pharmacy", "Transfer prescription"],
    ["Get help with a minor ailment", "I need help with a minor ailment", "Minor ailment"],
    ["Book a vaccine", "I’d like to book a vaccine", "Book a vaccine"],
  ]) {
    test(`"${bubble}" opens that service in the app`, async ({ page }) => {
      const link = page.getByRole("link", { name: bubble });
      if (!(await link.isVisible())) await page.locator(".picks summary", { hasText: row }).click();
      await link.click();
      await expect(page.getByRole("article", { name: card })).toBeVisible();
      await expect(page).toHaveURL(/\/chat$/);
    });
  }

  test("a medication question starts the chat with that message", async ({ page }) => {
    await page.locator(".picks summary", { hasText: "Ask about a medication" }).click();
    await page.getByRole("link", { name: "I have a question about a medication" }).click();
    await expect(page).toHaveURL(/\/chat$/);
    await expect(page.getByTestId("chat-shell")).toContainText("I have a question about a medication");
  });

  test("says nothing about cost", async ({ page }) => {
    // The owner's rule: a pharmacy's website may not advertise prices.
    expect(await page.locator("body").textContent()).not.toMatch(/\b(costs?|prices?|free|fees?|co-?pay\w*|cheap\w*|discounts?)\b|\$/i);
  });

  test("keeps the visitor's words when feedback can't be saved", async ({ page }) => {
    // These tests run with no database connected, so saving has to fail honestly.
    await page.getByLabel("Your feedback").fill("Bigger buttons, please");
    await page.getByRole("button", { name: "Send feedback" }).click();
    await expect(page.locator("#feedback-status")).toContainText("We couldn’t send your feedback");
    await expect(page.getByLabel("Your feedback")).toHaveValue("Bigger buttons, please");
  });
});
