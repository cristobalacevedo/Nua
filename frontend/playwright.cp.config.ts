import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e-cp",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  expect: { timeout: 10_000 },
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5173",
    viewport: { width: 1366, height: 860 },
    locale: "es-CL",
    timezoneId: "America/Santiago",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 860 } } }],
});
