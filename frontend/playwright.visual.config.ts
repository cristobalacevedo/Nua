import { defineConfig, devices } from "@playwright/test";

// Regresión visual (anexos/plan-pruebas-automatizadas.md, sección 7.3). Las capturas no dependen del backend
// ni del día: las respuestas de la API se grabaron una vez (e2e-visual/har/) y se reproducen con el reloj del
// navegador fijo en el día de la grabación. Las capturas base se generan y comparan dentro de la imagen
// oficial de Playwright (Linux), nunca en Windows: el renderizado de las fuentes cambia entre sistemas.
//
//   npm run visual            comparar (en Docker)
//   npm run visual:update     aceptar una diferencia intencional (en Docker; se sube en el mismo PR)
//   npm run visual:record     volver a grabar la API (en el host, con el stack de desarrollo y e2e_setup)
//
// (El tsconfig del frontend no incluye los tipos de Node; Playwright corre en Node y sí tiene `process`.)
declare const process: { env: Record<string, string | undefined> };
const RECORD = process.env.E2E_VISUAL_RECORD === "1";

const desktop = { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 860 } };
const mobile = { ...devices["Desktop Chrome"], viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true };

export default defineConfig({
  testDir: "./e2e-visual",
  snapshotPathTemplate: "{testDir}/capturas/{projectName}/{arg}{ext}",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "playwright-report-visual" }]] : "list",
  outputDir: "test-results-visual",
  // Las capturas salen siempre de la misma imagen de Docker, así que son iguales pixel a pixel: con un 1 % de
  // tolerancia, un campo nuevo en un formulario pasaba sin aviso.
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixelRatio: 0.0005, animations: "disabled", caret: "hide" } },
  use: {
    // Al grabar, el stack de desarrollo; al comparar, el build estático de e2e-visual/serve.mjs en el mismo origen
    // (las respuestas grabadas traen el CORS de http://localhost:5173).
    baseURL: "http://localhost:5173",
    locale: "es-CL",
    timezoneId: "America/Santiago",
    contextOptions: { reducedMotion: "reduce" },
  },
  globalSetup: RECORD ? "./e2e-visual/record-setup.mjs" : undefined,
  globalTeardown: RECORD ? "./e2e-visual/record-teardown.mjs" : undefined,
  webServer: RECORD
    ? undefined
    : { command: "node e2e-visual/serve.mjs", url: "http://localhost:5173/login", reuseExistingServer: false, timeout: 30_000 },
  projects: RECORD
    ? [{ name: "escritorio-claro", use: { ...desktop, colorScheme: "light" } }]
    : [
        { name: "escritorio-claro", use: { ...desktop, colorScheme: "light" } },
        { name: "escritorio-oscuro", use: { ...desktop, colorScheme: "dark" } },
        { name: "movil-claro", use: { ...mobile, colorScheme: "light" } },
        { name: "movil-oscuro", use: { ...mobile, colorScheme: "dark" } },
      ],
});
