import { expect, test } from "@playwright/test";

/** The public homepage: a static page in public/landing, served at "/". */
test.describe("the website", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("opens with the headline and leads into the patient app", async ({ page }) => {
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/hang up\.\s*message your pharmacist\./i);
    for (const link of await page.getByRole("link", { name: /message a pharmacist/i }).all()) {
      await expect(link).toHaveAttribute("href", "/chat");
    }
    await expect(page.getByRole("link", { name: "Pharmacy staff" })).toHaveAttribute("href", "/staff");
  });

  test("never shows an unfinished blank or scrolls sideways", async ({ page }) => {
    await expect(page.locator("body")).not.toContainText("[");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

  test("shows a sample chat for the service that is tapped", async ({ page }) => {
    await page.getByRole("button", { name: "Book a vaccine" }).click();
    const chat = page.getByRole("log", { name: "Sample chat" });
    await expect(chat).toContainText("Do you have any flu shot appointments?");
    await chat.getByRole("button", { name: "Weekend" }).click();
    await expect(chat).toContainText("I’ll check whether we have weekend appointments.");

    await page.getByRole("button", { name: "Refill a prescription" }).click();
    await expect(chat).toContainText("Can I refill my prescription?");
    await expect(chat).not.toContainText("weekend");
  });

  test("lets a visitor try the app as a demo, and says nothing is sent", async ({ page }) => {
    const sent: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST") sent.push(request.url());
    });
    await page.getByRole("button", { name: "Try the app demo" }).click();
    const demo = page.getByRole("dialog", { name: "Medixly app demo" });
    await expect(demo).toContainText("Demo · nothing is sent");

    await demo.getByRole("textbox").fill("Hello");
    await demo.getByRole("button", { name: "Send demo message" }).click();
    await expect(demo).toContainText("This is a demo, so nothing was sent.");

    await demo.getByRole("button", { name: "Choose a service" }).first().click();
    await demo.getByRole("button", { name: /video consultation/i }).click();
    await expect(demo).toContainText("Can we talk over video?");

    await page.keyboard.press("Escape");
    await expect(demo).toBeHidden();
    expect(sent).toEqual([]);
  });

  test("keeps the visitor's words when feedback can't be saved", async ({ page }) => {
    // These tests run with no database connected, so saving has to fail honestly.
    await page.getByLabel("Your feedback").fill("Bigger buttons, please");
    await page.getByRole("button", { name: "Send feedback" }).click();
    await expect(page.locator("#feedback-status")).toContainText("We couldn’t send your feedback");
    await expect(page.getByLabel("Your feedback")).toHaveValue("Bigger buttons, please");
  });
});
