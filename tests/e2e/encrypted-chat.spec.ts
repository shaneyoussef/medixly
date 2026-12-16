import { expect, test } from "@playwright/test";

/**
 * Two pages in one browser: the patient chat and the pharmacy inbox.
 * Each keeps its own key. The broadcast between them must not contain the
 * message text, and both screens must still be able to read it.
 */
test("a patient message opens on the pharmacy device and stays locked in transit", async ({ browser }) => {
  const context = await browser.newContext();
  const pharmacy = await context.newPage();
  const patient = await context.newPage();
  const secret = "Need the blue inhaler refilled today";

  await pharmacy.goto("/staff/messages/demo");
  await expect(pharmacy.getByTestId("encryption-status")).toContainText(/this device can open/i);

  await patient.goto("/chat");
  await patient.evaluate(() => {
    const target = window as Window & { __wires?: string[] };
    target.__wires = [];
    const channel = new BroadcastChannel("medixly-e2e-demo");
    channel.onmessage = (event) => {
      target.__wires?.push(JSON.stringify(event.data));
    };
  });

  await expect(patient.getByTestId("chat-shell")).toHaveAttribute("data-encryption", "ready", {
    timeout: 15_000,
  });

  await patient.getByTestId("composer-input").fill(secret);
  await patient.getByTestId("composer-send").click();

  await expect(patient.getByTestId("secure-message")).toHaveText(secret);
  await expect(patient.getByTestId("encrypted-badge")).toContainText(/encrypted/i);
  await expect(pharmacy.getByTestId("secure-message")).toHaveText(secret, { timeout: 15_000 });

  const wires = await patient.evaluate(
    () => (window as Window & { __wires?: string[] }).__wires?.join("\n") ?? "",
  );
  expect(wires.length).toBeGreaterThan(0);
  expect(wires).not.toContain(secret);

  const stored = await patient.evaluate(() => JSON.stringify(window.localStorage));
  expect(stored).not.toContain(secret);

  await context.close();
});
