import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  // Tests that publish into the same preview catalogue share counts and pagination.
  workers: process.env.RFP_E2E_DATABASE_URL ? 1 : undefined,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 960 } } },
    { name: "mobile", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
