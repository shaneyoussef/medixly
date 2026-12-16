import { expect, test } from "@playwright/test";

/**
 * With no Supabase configured there is nobody to authenticate, so the
 * dashboard runs as a clearly labelled demo. These tests hold it to that:
 * it must look like a dashboard, and it must never appear to change anything.
 */
test.describe("pharmacist dashboard", () => {
  test("opens on the overview and says it is a demo", async ({ page }) => {
    await page.goto("/staff");

    await expect(page.getByRole("heading", { name: /today at the pharmacy/i })).toBeVisible();
    await expect(page.getByTestId("staff-demo-banner")).toContainText(/invented/i);
  });

  test("leads with what needs attention, not with a wall of rows", async ({ page }) => {
    await page.goto("/staff");

    await expect(page.getByTestId("tile-late")).toBeVisible();
    await expect(page.getByTestId("tile-new")).toBeVisible();
    await expect(page.getByTestId("tile-in-progress")).toBeVisible();
    await expect(page.getByTestId("tile-waiting-on-patient")).toBeVisible();

    // A one-pharmacist pharmacy has nothing to divide up.
    await expect(page.getByTestId("tile-unassigned")).toHaveCount(0);
    await expect(page.getByTestId("tile-mine")).toHaveCount(0);

    // The oldest waiting request is flagged rather than left to be spotted.
    await expect(page.getByTestId("overdue-flag").first()).toBeVisible();
  });

  test("filters the queue, and each filter shows its own count", async ({ page }) => {
    await page.goto("/staff/inbox");

    await expect(page.getByTestId("request-R-1042")).toBeVisible();
    // A completed request is not in the open queue.
    await expect(page.getByTestId("request-R-1030")).toHaveCount(0);

    await page.getByTestId("filter-all").click();
    await expect(page.getByTestId("request-R-1030")).toBeVisible();

    await expect(page.getByTestId("filter-unassigned")).toHaveCount(0);
    await expect(page.getByTestId("filter-mine")).toHaveCount(0);

    await page.getByTestId("filter-waiting_on_patient").click();
    await expect(page.getByTestId("request-R-1036")).toBeVisible();
    await expect(page.getByTestId("request-R-1042")).toHaveCount(0);
  });

  test("shows one request with its history and only the allowed next steps", async ({ page }) => {
    await page.goto("/staff/inbox");
    await page.getByTestId("request-R-1042").click();

    await expect(page.getByText("R-1042")).toBeVisible();
    await expect(page.getByRole("heading", { name: /history/i })).toBeVisible();

    // A new request can be started, queried or refused — never completed.
    await expect(page.getByTestId("transition-IN_PROGRESS")).toBeVisible();
    await expect(page.getByTestId("transition-NEEDS_INFO")).toBeVisible();
    await expect(page.getByTestId("transition-REJECTED")).toBeVisible();
    await expect(page.getByTestId("transition-COMPLETED")).toHaveCount(0);
  });

  test("offers no way to reopen a finished request", async ({ page }) => {
    await page.goto("/staff/inbox?filter=all");
    await page.getByTestId("request-R-1030").click();

    await expect(page.getByText(/this request is finished/i)).toBeVisible();
    await expect(page.getByTestId("transition-IN_PROGRESS")).toHaveCount(0);
  });

  test("insists on a note before telling a patient something", async ({ page }) => {
    await page.goto("/staff/inbox");
    await page.getByTestId("request-R-1042").click();

    await page.getByTestId("transition-NEEDS_INFO").click();
    await expect(page.getByTestId("transition-error")).toContainText(/write a short note/i);
  });

  test("changes nothing in the demo, and says so", async ({ page }) => {
    await page.goto("/staff/inbox");
    await page.getByTestId("request-R-1042").click();

    await page.getByTestId("transition-IN_PROGRESS").click();
    await expect(page.getByTestId("transition-error")).toContainText(/nothing was changed/i);
    // The request is still exactly where it was.
    await expect(page.locator('[data-status="SUBMITTED"]')).toBeVisible();
    await expect(page.locator('[data-status="IN_PROGRESS"]')).toHaveCount(0);
  });

  test("does not clutter a solo pharmacy with assignment", async ({ page }) => {
    await page.goto("/staff/inbox");
    await page.getByTestId("request-R-1042").click();

    // Nothing to hand over when there is only one of you.
    await expect(page.getByRole("heading", { name: /assigned to/i })).toHaveCount(0);
  });

  test("shows two-step login as unavailable in the demo rather than faking it", async ({ page }) => {
    await page.goto("/staff/settings");
    const twoStep = page.locator("section", { has: page.getByRole("heading", { name: "Two-step login" }) });
    await expect(twoStep).toBeVisible();
    await expect(twoStep.getByText(/not available in the demo/i)).toBeVisible();
    await expect(page.getByTestId("mfa-on")).toHaveCount(0);
  });

  test("the setup screen says plainly that it needs the account service", async ({ page }) => {
    await page.goto("/staff/security");
    await expect(page.getByRole("heading", { name: /turn on two-step login/i })).toBeVisible();
    await expect(page.getByText(/not connected in this build/i)).toBeVisible();
    // No fake QR code is drawn.
    await expect(page.getByTestId("mfa-qr")).toHaveCount(0);
  });

  test("does not hide unbuilt screens behind a convincing shell", async ({ page }) => {
    // Vaccines and Video are built now; Orders is still a placeholder.
    await page.goto("/staff/orders");
    await expect(page.getByText(/not built yet/i)).toBeVisible();
    await expect(page.getByText(/there is no data here to show/i)).toBeVisible();
  });

  test("works at counter width and at phone width", async ({ page }) => {
    await page.goto("/staff/inbox");
    await page.setViewportSize({ width: 390, height: 844 });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.getByTestId("nav-requests")).toBeVisible();
  });

  test("shows the retention policy and refuses changes in the demo", async ({ page }) => {
    await page.goto("/staff/settings");
    const form = page.getByTestId("retention-settings");
    await expect(form.locator('input[name="chatDays"]')).toHaveValue("365");
    await form.getByRole("button", { name: /save retention periods/i }).click();
    await expect(form.getByRole("alert")).toContainText(/demo dashboard, so nothing was changed/i);

    await page.goto("/staff");
    await expect(page.getByTestId("retention-reminder")).toContainText(/copy anything clinically relevant/i);
  });

  test("offers a records hold on a request and refuses it in the demo", async ({ page }) => {
    await page.goto("/staff/inbox/demo_1");
    const hold = page.getByTestId("records-hold");
    await hold.getByPlaceholder(/reason/i).fill("Access request received");
    await hold.getByRole("button", { name: /place hold/i }).click();
    await expect(hold.getByRole("alert")).toContainText(/nothing was changed/i);
  });

  test("shows the recovery code section, unavailable in the demo", async ({ page }) => {
    await page.goto("/staff/settings");
    await expect(page.getByRole("heading", { name: "Recovery code" })).toBeVisible();
    await expect(page.getByTestId("recovery-settings")).toContainText(/not available in the demo/i);
  });
  test("shows the vaccine board in the demo and refuses changes", async ({ page }) => {
    await page.goto("/staff/vaccines");
    await expect(page.getByTestId("vaccine-board-demo")).toBeVisible();
    await expect(page.getByText("No clinic days have patients yet.")).toBeVisible();
    await page.getByTestId("vaccine-tab-stock").click();
    await page.getByTestId("vaccine-stock-pfizer-vial").getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("vaccine-board").getByRole("alert")).toContainText(/demo changes nothing/i);
    await page.getByTestId("vaccine-tab-links").click();
    await expect(page.getByTestId("vaccine-email")).toContainText(/not connected/i);
    await expect(page.getByTestId("vaccine-calendar")).toContainText(/Off/);
  });
});

