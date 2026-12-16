import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "line" : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "on-first-retry",
    // This container ships a preinstalled Chromium. Point Playwright at it
    // instead of downloading a matching build.
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : undefined,
  },
  projects: [
    // Patients are mobile-first, so their screens are checked on a phone.
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"] },
      testIgnore: /staff\.spec\.ts/,
    },
    // Pharmacy staff work at a counter, so the dashboard is checked on a desktop.
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /staff\.spec\.ts/,
    },
  ],
  webServer: {
    // These tests assert the honest "not connected" behaviour, so they build
    // and serve with the account-service values blanked. NEXT_PUBLIC_* values
    // are inlined at build time, so the blanking must happen at build, not
    // only at start — and process env wins over a developer's .env.local.
    command: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY= SUPABASE_SECRET_KEY= npm run build && NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY= SUPABASE_SECRET_KEY= npm run start -- --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
