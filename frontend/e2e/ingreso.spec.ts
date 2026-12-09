import { test, expect } from "@playwright/test";
import { NEEDS_DATA, e2eData, hasData, todayInChile } from "./support/data";
import { emailOf, password, sessionOf } from "./support/session";

// Ingreso y sesión (anexos/plan-pruebas-automatizadas.md, sección 8.2, fase P5): "Recordar", un 401 en
// medio del uso, el enlace directo sin sesión (DEF-25), la corredora cancelada y la cuenta del staff.

test.skip(!hasData(), NEEDS_DATA);

async function fillLogin(page: import("@playwright/test").Page, email: string, remember = false) {
  await page.goto("/login");
  await page.getByLabel("Correo", { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(password());
  const box = page.getByLabel("Recordar mi correo en este equipo");
  if (remember) await box.check();
  else await box.uncheck();
  await page.getByRole("button", { name: "Ingresar" }).click();
}

test("sin «Recordar», la sesión no pasa a otra pestaña; con «Recordar», sí", { tag: ["@RF01"] }, async ({ context, page }) => {
  await fillLogin(page, emailOf("corredor"));
  await expect(page).toHaveURL(/\/dashboard$/);
  // Una pestaña nueva no tiene el sessionStorage de la anterior: pide ingresar.
  const otherTab = await context.newPage();
  await otherTab.goto("/dashboard/propiedades");
  await expect(otherTab).toHaveURL(/\/login/);
  await otherTab.close();

  await page.getByRole("banner").locator('button[aria-haspopup="menu"]').click();
  await page.getByRole("menuitem", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await fillLogin(page, emailOf("corredor"), true);
  await expect(page).toHaveURL(/\/dashboard$/);
  const rememberedTab = await context.newPage();
  await rememberedTab.goto("/dashboard/propiedades");
  await expect(rememberedTab.getByRole("navigation", { name: "Principal" })).toBeVisible();
  await expect(rememberedTab).toHaveURL(/\/dashboard\/propiedades$/);
  // Y el correo queda escrito la próxima vez.
  await rememberedTab.close();
});

test.describe("con la sesión del corredor", () => {
  test.use({ storageState: sessionOf("corredor") });

  test("DEF-25 un 401 en medio del uso lleva al ingreso y, al volver a entrar, a la misma página", { tag: ["@regresion", "@DEF-25", "@RF01"] }, async ({ page }) => {
    // El servidor deja de aceptar el token (p. ej. venció) cuando la página pide las cuotas del mes.
    await page.route("**/api/payments/**", (route) => route.fulfill({ status: 401, json: { detail: "Token inválido." } }));
    const month = todayInChile().slice(0, 7);
    // La app sale a /login mientras la página carga: no se espera el evento "load".
    await page.goto(`/dashboard/pagos?mes=${month}`, { waitUntil: "commit" });
    await expect(page).toHaveURL(/\/login\?motivo=expirada&volver=/);
    await expect(page.getByText(/Tu sesión expiró/)).toBeVisible();

    await page.unroute("**/api/payments/**");
    await page.getByLabel("Correo", { exact: true }).fill(emailOf("corredor"));
    await page.getByLabel("Contraseña", { exact: true }).fill(password());
    await page.getByRole("button", { name: "Ingresar" }).click();
    await expect(page).toHaveURL(new RegExp(`/dashboard/pagos\\?mes=${month}$`));
  });
});

test("DEF-25 un enlace a una ficha sin sesión abre la ficha después de ingresar", { tag: ["@regresion", "@DEF-25", "@RF01"] }, async ({ page }) => {
  const { portfolio } = e2eData();
  await page.goto(`/dashboard/arriendos?arriendo=${portfolio.rental}`);
  await expect(page).toHaveURL(/\/login\?volver=/);
  await page.getByLabel("Correo", { exact: true }).fill(emailOf("titular"));
  await page.getByLabel("Contraseña", { exact: true }).fill(password());
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/arriendos\\?arriendo=${portfolio.rental}$`));
  await expect(page.getByRole("dialog", { name: "Av. Libro 101" })).toBeVisible();
});

test("una corredora cancelada no ingresa y el ingreso explica por qué", { tag: ["@RF01"] }, async ({ page }) => {
  await fillLogin(page, e2eData().scenarios.cancelada.users.titular);
  await expect(page.getByText(/La suscripción de tu corredora está cancelada: ya no puedes ingresar/)).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test("una cuenta del equipo de Nua no ingresa a la app", { tag: ["@RF01"] }, async ({ page }) => {
  await fillLogin(page, e2eData().staff);
  await expect(page.getByText("Esta cuenta es del equipo de Nua: ingresa desde la consola.")).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});
