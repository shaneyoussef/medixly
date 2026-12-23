import { expect, test } from "@playwright/test";

test.describe("chat shell on a phone", () => {
  test("opens a service card from the composer without submitting it", async ({ page }) => {
    await page.goto("/chat");

    // Home screen is the conversation, with the first-use coachmark on +.
    await expect(page.getByTestId("timeline-empty")).toHaveCount(0);
    await expect(page.getByTestId("dev-banner")).toHaveCount(0);
    await expect(page.getByTestId("encryption-status")).toHaveCount(0);
    await expect(page.getByText("Welcome to Medixly")).toHaveCount(0);
    await expect(page.getByText("Sara Demo")).toHaveCount(0);
    await expect(page.getByTestId("composer-input")).toBeVisible();
    await expect(page.getByTestId("coachmark")).toBeVisible();

    await page.getByTestId("open-service-menu").click();
    await page.getByTestId("service-option-REFILL").click();

    // The card opens with the one tap; there is no chip or Send step.
    await expect(page.getByTestId("service-chip")).toHaveCount(0);

    const card = page.getByTestId("service-card-REFILL");
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute("data-phase", "input");
    await expect(card.getByTestId("not-submitted-badge")).toBeVisible();
  });

  test("keeps the header and Send visible while typing", async ({ page }) => {
    await page.goto("/chat");

    const input = page.getByTestId("composer-input");
    await input.fill("Line one\nLine two\nLine three\nLine four\nLine five\nLine six");

    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();

    const header = await page.locator("header").boundingBox();
    const send = await page.getByTestId("composer-send").boundingBox();
    expect(header).not.toBeNull();
    expect(send).not.toBeNull();

    // Header stays pinned at the top and Send stays inside the viewport.
    expect(header!.y).toBeLessThanOrEqual(1);
    expect(send!.y + send!.height).toBeLessThanOrEqual(viewport!.height);
  });

  test("the page never scrolls sideways at phone width", async ({ page }) => {
    await page.goto("/chat");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("explains retention and offers no Clear chat without a session", async ({ page }) => {
    await page.goto("/chat");
    await page.getByTestId("coachmark-dismiss").click();
    await page.getByRole("button", { name: /open menu/i }).click();
    await expect(page.getByRole("link", { name: "Privacy" })).toBeVisible();
    // No session means nothing stored to clear.
    await expect(page.getByRole("button", { name: "Clear chat" })).toHaveCount(0);

    await page.goto("/privacy");
    await expect(page.getByTestId("privacy-retention")).toContainText("12 months after they are sent");
    await expect(page.getByTestId("privacy-retention")).toContainText(/nothing is deleted until that is resolved/i);
  });

  test("lists My requests, asking a visitor with no session to sign in first", async ({ page }) => {
    await page.goto("/activity");
    await expect(page.getByRole("heading", { name: "My requests" })).toBeVisible();
    await expect(page.getByText(/sign in, or continue as a guest, to see the requests/i)).toBeVisible();
  });
});


test.describe("vaccine booking in the chat", () => {
  test("the old /vaccines page opens the chat's vaccine card, and a pool place survives a reload", async ({ page }) => {
    await page.goto("/vaccines");
    await expect(page).toHaveURL(/\/chat$/);
    const card = page.getByTestId("vaccine-booking");
    await expect(card).toBeVisible();

    await card.getByTestId("vaccine-option-moderna-vial").click();
    await card.getByTestId("vaccine-name").fill("Pat Doe");
    await card.getByTestId("vaccine-email").fill("pat@example.test");
    await card.getByTestId("vaccine-phone").fill("613 555 0199");
    await card.getByTestId("vaccine-consent").check();
    await card.getByTestId("vaccine-submit").click();
    await expect(card.getByTestId("vaccine-booked")).toBeVisible();
    await expect(page.getByTestId("vaccine-pool-place")).toContainText("1/5 in the pool");

    await page.reload();
    await expect(page.getByTestId("vaccine-pool-place")).toContainText("#1 in line");
  });
});

test.describe("minor ailment: acne", () => {
  test("a Yes to any question recommends a doctor and sends nothing", async ({ page }) => {
    await page.goto("/chat");
    await page.getByTestId("open-service-menu").click();
    await page.getByTestId("service-option-MINOR_AILMENT").click();
    await page.getByTestId("minor-ailment-condition").selectOption("acne");
    await page.getByTestId("minor-ailment-submit").click();
    await page.getByTestId("answer-acne-urgent-no").click();
    await page.getByTestId("screening-next-acne-urgent").click();
    await page.getByTestId("answer-acne-symptoms-no").click();
    await page.getByTestId("screening-next-acne-symptoms").click();
    await page.getByTestId("answer-acne-medication-no").click();
    await page.getByTestId("answer-acne-distress-no").click();
    await page.getByTestId("answer-acne-oral-yes").click();
    await expect(page.getByTestId("minor-ailment-refer")).toContainText("Please see your doctor");
    await expect(page.getByTestId("minor-ailment-stopped")).toContainText("Nothing was sent to the pharmacy.");
  });
});

test.describe("cards follow the patient", () => {
  test("each next minor-ailment card and the result come into view without scrolling", async ({ page }) => {
    await page.goto("/chat");
    await page.getByTestId("open-service-menu").click();
    await page.getByTestId("service-option-MINOR_AILMENT").click();
    await page.getByTestId("minor-ailment-condition").selectOption("acne");
    await page.getByTestId("minor-ailment-submit").click();
    await expect(page.getByTestId("screening-acne-urgent")).toBeInViewport({ ratio: 0.3 });
    await page.getByTestId("answer-acne-urgent-no").click();
    await page.getByTestId("screening-next-acne-urgent").click();
    await expect(page.getByTestId("screening-acne-symptoms")).toBeInViewport({ ratio: 0.3 });
    await page.getByTestId("answer-acne-symptoms-no").click();
    await page.getByTestId("screening-next-acne-symptoms").click();
    await expect(page.getByTestId("screening-acne-more")).toBeInViewport({ ratio: 0.3 });
    await page.getByTestId("answer-acne-medication-yes").click();
    await expect(page.getByTestId("minor-ailment-stopped")).toBeInViewport({ ratio: 0.3 });
  });

  test("the vaccine card's next step comes into view", async ({ page }) => {
    await page.goto("/chat");
    await page.getByTestId("open-service-menu").click();
    await page.getByTestId("service-option-VACCINE").click();
    await page.getByTestId("vaccine-option-flu-standard").click();
    const day = page.locator("[data-testid^='vaccine-day-']").first();
    await expect(day).toBeInViewport();
    await day.click();
    await expect(page.getByTestId("vaccine-name")).toBeInViewport();
  });
});
