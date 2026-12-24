import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Regresión visual (plan de pruebas, sección 7.3; configuración en playwright.visual.config.ts).
//
// Cada captura tiene su grabación de la API en har/<nombre>.har. Al grabar (E2E_VISUAL_RECORD=1) se recorre el
// stack de desarrollo con la cuenta titular de e2e_setup y se guardan las respuestas; al comparar se reproducen
// con el reloj fijo en el día de la grabación (data/meta.json), así las fechas relativas, la UF y los montos
// no cambian. Una petición que no está grabada se corta: la pantalla cambia y la prueba falla.

declare const process: { env: Record<string, string | undefined> };
const RECORD = process.env.E2E_VISUAL_RECORD === "1";
const here = new URL(".", import.meta.url);
const path = (relative: string) => fileURLToPath(new URL(relative, here));
const har = (name: string) => path(`har/${name}.har`);
// Al grabar, la sesión real del titular (e2e/global-setup.mjs); al comparar, la misma sin firma (data/session.json).
const SESSION = RECORD ? path("../e2e/.auth/titular.json") : path("data/session.json");
const RECORDED_AT = RECORD ? null : JSON.parse(readFileSync(new URL("data/meta.json", here), "utf8")).recordedAt;

// Las nueve pantallas, en claro y oscuro, a 1366 y a 375 px.
const SCREENS: { name: string; path: string; session?: false }[] = [
  { name: "ingreso", path: "/login", session: false },
  { name: "resumen", path: "/dashboard" },
  { name: "arriendos", path: "/dashboard/arriendos" },
  { name: "pagos", path: "/dashboard/pagos" },
  { name: "propiedades", path: "/dashboard/propiedades" },
  { name: "personas", path: "/dashboard/personas" },
  { name: "gastos", path: "/dashboard/gastos" },
  { name: "riesgo", path: "/dashboard/riesgo" },
  { name: "configuracion", path: "/dashboard/configuracion/cuenta" },
];

// Una ficha y un formulario abiertos por módulo, solo en escritorio claro.
const PANELS: { name: string; path: string; open?: (page: Page) => Promise<void> }[] = [
  { name: "ficha-arriendo", path: "/dashboard/arriendos", open: openFirstRow },
  { name: "ficha-propiedad", path: "/dashboard/propiedades", open: openFirstRow },
  { name: "ficha-persona", path: "/dashboard/personas", open: openFirstRow },
  { name: "ficha-gasto", path: "/dashboard/gastos", open: openFirstRow },
  { name: "nuevo-arriendo", path: "/dashboard/arriendos?nuevo=1" },
  { name: "nueva-propiedad", path: "/dashboard/propiedades?nueva=1" },
  { name: "nueva-persona", path: "/dashboard/personas?nuevo=propietario" },
  { name: "nuevo-gasto", path: "/dashboard/gastos?nuevo=1" },
];

// Las listas son tablas (filas tr) o, en Gastos, una lista (li); el primer botón de la fila abre la ficha.
async function openFirstRow(page: Page) {
  await page.getByRole("main").locator("tbody tr, li:has(> div > button)").first().getByRole("button").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
}

// Peticiones a la API que siguen sin respuesta en cada página. "networkidle" no sirve al abrir una ficha: ya se
// cumplió al cargar la lista, y las secciones de la ficha piden lo suyo después.
const pending = new WeakMap<Page, Set<unknown>>();

async function prepare(page: Page, name: string) {
  const open = new Set<unknown>();
  pending.set(page, open);
  page.on("request", (request) => {
    if (request.url().includes("/api/")) open.add(request);
  });
  page.on("requestfinished", (request) => open.delete(request));
  page.on("requestfailed", (request) => open.delete(request));
  if (RECORD) {
    await page.routeFromHAR(har(name), { url: /\/api\//, update: true, updateContent: "embed" });
  } else {
    await page.clock.setFixedTime(new Date(RECORDED_AT));
    await page.routeFromHAR(har(name), { url: /\/api\//, notFound: "abort" });
  }
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.getByText("Cargando…")).toHaveCount(0);
  await expect(page.getByRole("status", { name: /^Cargando/ })).toHaveCount(0);
  // Dos revisiones seguidas sin peticiones: una respuesta puede gatillar otra.
  let calm = 0;
  await expect.poll(() => (calm = pending.get(page)?.size ? 0 : calm + 1), { intervals: [150] }).toBeGreaterThan(2);
}

async function capture(page: Page, name: string) {
  await settle(page);
  // Al grabar solo se guardan las respuestas de la API.
  if (!RECORD) await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
}

test.describe("pantallas", () => {
  for (const screen of SCREENS) {
    test.describe(screen.name, () => {
      if (screen.session !== false) test.use({ storageState: SESSION });
      test(screen.name, async ({ page }) => {
        await prepare(page, screen.name);
        await page.goto(screen.path);
        if (screen.name === "ingreso") await expect(page.getByText("Servidor en línea")).toBeVisible();
        await capture(page, screen.name);
      });
    });
  }
});

test.describe("fichas y formularios", () => {
  test.use({ storageState: SESSION });
  for (const panel of PANELS) {
    test(panel.name, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "escritorio-claro", "solo en escritorio claro");
      await prepare(page, panel.name);
      await page.goto(panel.path);
      await settle(page);
      if (panel.open) await panel.open(page);
      await expect(page.getByRole("dialog")).toBeVisible();
      await capture(page, panel.name);
    });
  }
});
