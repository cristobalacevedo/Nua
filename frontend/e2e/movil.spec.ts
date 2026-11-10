import { test, expect, type Page } from "@playwright/test";

// El Libro en un teléfono (375 px): ninguna página se desborda a lo ancho, la cabecera navega
// y el panel lateral ocupa la pantalla y se cierra. Solo lee datos.
declare const process: { env: Record<string, string | undefined> };
const USERNAME = process.env.E2E_USERNAME ?? "admin";
const PASSWORD = process.env.E2E_PASSWORD ?? "admin123";

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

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
  "/dashboard/configuracion/equipo",
  "/dashboard/configuracion/catalogos",
];

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Usuario", { exact: true }).fill(USERNAME);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

const overflows = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

test("ninguna página se desborda a lo ancho a 375 px", async ({ page }) => {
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

test("la cabecera navega y el panel ocupa la pantalla", async ({ page }) => {
  await signIn(page);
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
