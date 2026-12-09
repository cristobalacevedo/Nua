import { defineConfig, devices } from "@playwright/test";

// Casos CP-01..15 con una captura por caso (evidencia para los informes). Usan la corredora de e2e_setup, igual que
// los e2e (E2E_SETUP=off para otro entorno, con E2E_EMAIL, E2E_PASSWORD y E2E_OTHER_EMAIL).
export default defineConfig({
  testDir: "./e2e-cp",
  globalSetup: "./e2e/global-setup.mjs",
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
