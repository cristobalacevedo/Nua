import { test, expect, type Page } from "@playwright/test";
import { openDashboard, sessionOf, signIn } from "./support/session";

// El Libro en un teléfono (375 px): ninguna página se desborda a lo ancho, la cabecera navega
// y el panel lateral ocupa la pantalla y se cierra. Solo lee datos. Parte con la sesión guardada del
// titular (e2e/global-setup.mjs), salvo el primero, que también revisa el ingreso.
test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, storageState: sessionOf("titular") });

const PAGES = [
  "/dashboard",
  "/dashboard/arriendos",
  "/dashboard/pagos",
  "/dashboard/propiedades",
  "/dashboard/personas",
  "/dashboard/gastos",
  "/dashboard/riesgo",
  "/dashboard/configuracion/cuenta",
  "/dashboard/configuracion/seguridad",
  "/dashboard/configuracion/preferencias",
  "/dashboard/configuracion/corredora",
  "/dashboard/configuracion/equipo",
  "/dashboard/configuracion/catalogos",
];

const overflows = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

test.describe("sin sesión", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("ninguna página se desborda a lo ancho a 375 px", { tag: ["@movil", "@RNF07"] }, async ({ page }) => {
    // Recorre 13 páginas esperando que la red quede quieta en cada una: con los demás specs en paralelo
    // contra el servidor de desarrollo pasaba los 30 s por defecto.
    test.slow();
    await page.goto("/login");
    expect(await overflows(page), "/login").toBe(false);
    await signIn(page);
    const wide: string[] = [];
    for (const url of PAGES) {
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      if (await overflows(page)) wide.push(url);
    }
    expect(wide).toEqual([]);
  });
});

test("la cabecera navega y el panel ocupa la pantalla", { tag: ["@movil", "@RNF07"] }, async ({ page }) => {
  await openDashboard(page);
  const nav = page.getByRole("navigation").first();
  await nav.getByRole("link", { name: "Gastos" }).click();
  await expect(page).toHaveURL(/\/dashboard\/gastos$/);
  await expect(page.getByRole("heading", { level: 1, name: "Gastos" })).toBeVisible();

  await page.getByRole("button", { name: "Registrar gasto" }).click();
  const panel = page.getByRole("dialog", { name: "Registrar gasto" });
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(box && Math.round(box.width)).toBeGreaterThanOrEqual(370);
  await panel.getByRole("button", { name: "Cancelar" }).click();
  await expect(panel).toHaveCount(0);

  // El menú de cuenta se abre desde "Cuenta" y lleva a Configuración.
  await page.getByRole("button", { name: "Cuenta" }).click();
  await page.getByRole("menuitem", { name: "Preferencias" }).click();
  await expect(page).toHaveURL(/\/dashboard\/configuracion\/preferencias$/);
});

// Auditoría de diseño adaptable (2026-11-11): a 375 px la barra solo muestra dos de siete ítems.
test("la navegación se desplaza hasta la página activa", { tag: ["@movil", "@RNF07"] }, async ({ page }) => {
  await openDashboard(page);
  const nav = page.getByRole("navigation", { name: "Principal" });
  for (const name of ["Riesgo", "Gastos", "Resumen"]) {
    await nav.getByRole("link", { name }).click();
    const link = nav.getByRole("link", { name });
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect
      .poll(async () => {
        const [n, l] = [await nav.boundingBox(), await link.boundingBox()];
        return Boolean(n && l && l.x >= n.x - 1 && l.x + l.width <= n.x + n.width + 1);
      }, { message: `"${name}" se ve en la barra` })
      .toBe(true);
  }
});

test("el formulario de propiedad no se aprieta a 320 px", { tag: ["@movil", "@regresion", "@DEF-09", "@RNF07"] }, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openDashboard(page);
  await page.goto("/dashboard/propiedades?nueva=1");
  const panel = page.getByRole("dialog", { name: "Nueva propiedad" });
  const width = async (label: string) => (await panel.getByLabel(label, { exact: true }).boundingBox())?.width ?? 0;
  expect(await width("Calle")).toBeGreaterThanOrEqual(240);
  expect(await width("Valor de la propiedad")).toBeGreaterThanOrEqual(120);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test("con el dedo, los filtros y los controles de texto miden 44 px de alto", { tag: ["@movil", "@regresion", "@DEF-09", "@RNF07"] }, async ({ page }) => {
  await openDashboard(page);
  expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
  await page.goto("/dashboard/arriendos");
  const filters = page.getByRole("group", { name: "Filtrar contratos" }).getByRole("button");
  await expect(filters.first()).toBeVisible();
  const heights = await filters.evaluateAll((buttons) => buttons.map((b) => b.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  for (const h of heights) expect(h).toBeGreaterThanOrEqual(43.5);
  expect((await page.getByRole("button", { name: /^Avisos/ }).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(43.5);
});
