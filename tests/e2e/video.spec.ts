import { expect, test } from "@playwright/test";

// A real WebRTC call between a patient tab and a pharmacist tab of one
// browser (the demo), with Chromium's fake camera and microphone.
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  },
});

test("a patient asks for a video call, the pharmacist calls, and both connect", async ({ context }) => {
  const patient = await context.newPage();
  await patient.goto("/chat");
  await patient.getByTestId("open-service-menu").click();
  await patient.getByTestId("service-option-VIDEO_CALL").click();
  await patient.getByTestId("video-request").click();
  await expect(patient.getByTestId("video-requested")).toContainText("Video call requested");

  const pharmacist = await context.newPage();
  await pharmacist.setViewportSize({ width: 1280, height: 800 });
  await pharmacist.goto("/staff/video");
  await expect(pharmacist.getByTestId("video-request-row")).toContainText("As soon as possible");
  await pharmacist.getByTestId("video-start").click();
  await expect(pharmacist.getByTestId("call-status")).toContainText(/Calling|Connecting/);

  await expect(patient.getByTestId("video-ringing")).toContainText("Sara Demo R.Ph", { timeout: 15_000 });
  await patient.getByTestId("video-join").click();

  await expect(patient.getByTestId("call-screen")).toHaveAttribute("data-state", "connected", { timeout: 20_000 });
  await expect(pharmacist.getByTestId("call-screen")).toHaveAttribute("data-state", "connected", { timeout: 20_000 });
  await expect(patient.getByTestId("call-status")).toContainText("Sara Demo R.Ph");

  await pharmacist.getByTestId("end-call").click();
  await expect(pharmacist.getByText("Call ended.")).toBeVisible();
  await expect(patient.getByTestId("call-screen")).toHaveCount(0, { timeout: 15_000 });
  await expect(patient.getByTestId("video-last-call")).toContainText("Sara Demo R.Ph");
});
