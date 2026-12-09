import { test, expect } from "@playwright/test";
import { emailOf, password } from "./support/session";

// Humo de interfaz (anexos/plan-pruebas-automatizadas.md, sección 6.2): el proyecto `smoke` de
// playwright.config.ts, que corre antes que los demás (si falla, el resto no corre). Solo lee, así que
// sirve contra cualquier entorno con una cuenta de humo:
//   - con el stack de desarrollo, la cuenta titular de e2e_setup;
//   - con otro entorno, E2E_SETUP=off, E2E_BASE_URL, E2E_EMAIL y E2E_PASSWORD (la de manage.py seed_smoke).
// La cuenta necesita al menos un contrato: el humo abre su ficha.

const PAGES = [
  { link: "Resumen", url: /\/dashboard$/ },
  { link: "Arriendos", url: /\/dashboard\/arriendos$/ },
  { link: "Pagos", url: /\/dashboard\/pagos$/ },
  { link: "Propiedades", url: /\/dashboard\/propiedades$/ },
  { link: "Personas", url: /\/dashboard\/personas$/ },
  { link: "Gastos", url: /\/dashboard\/gastos$/ },
  { link: "Riesgo", url: /\/dashboard\/riesgo$/ },
];

test("ingresa, recorre la cabecera, abre una ficha y cierra la sesión", { tag: ["@smoke", "@RF01", "@RF05", "@RF13"] }, async ({ page }) => {
  // Menos de un minuto, también contra un despliegue lento.
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });

  await page.goto("/login");
  await expect(page.getByText("Servidor en línea")).toBeVisible();
  await page.getByLabel("Correo", { exact: true }).fill(emailOf());
  await page.getByLabel("Contraseña", { exact: true }).fill(password());
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  const nav = page.getByRole("navigation", { name: "Principal" });
  const main = page.getByRole("main");
  for (const { link, url } of PAGES) {
    await test.step(link, async () => {
      const item = nav.getByRole("link", { name: link });
      await item.click();
      await expect(page).toHaveURL(url);
      await expect(item).toHaveAttribute("aria-current", "page");
      await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Algo salió mal" })).toHaveCount(0);
    });
  }

  await test.step("abre y cierra la ficha de un contrato", async () => {
    await nav.getByRole("link", { name: "Arriendos" }).click();
    await main.locator("tbody tr").first().getByRole("button").first().click();
    await expect(page).toHaveURL(/arriendo=[0-9a-f-]{36}/);
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText(/de \d+ pagadas/)).toBeVisible();
    await sheet.getByRole("button", { name: "Cerrar" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(/\/dashboard\/arriendos$/);
  });

  await test.step("cierra la sesión", async () => {
    await page.getByRole("banner").locator('button[aria-haspopup="menu"]').click();
    await page.getByRole("menuitem", { name: "Cerrar sesión" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  expect(errors, "errores en la consola del navegador").toEqual([]);
});
