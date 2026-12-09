import { test, expect, type Page } from "@playwright/test";
import { NEEDS_DATA, apiAs, e2eData, hasData } from "./support/data";
import { password, sessionOf, signIn } from "./support/session";

// Configuración (sección 8.2): Mi cuenta (nombre y correo, e ingresar con el correo nuevo), Seguridad
// (cambiar la clave; la anterior deja de servir), Datos de la corredora con el logo, transferir la
// titularidad y Plan y uso. Las cuentas que cambian (clave@, correo@, la Corredora E2E Traspaso) son de
// e2e_setup y solo las usa esta prueba.

test.skip(!hasData(), NEEDS_DATA);

// Playwright corre en Node, que tiene Buffer; el tsconfig del frontend no incluye sus tipos.
declare const Buffer: { from(data: string, encoding: "base64"): any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function signOut(page: Page) {
  await page.getByRole("banner").locator('button[aria-haspopup="menu"]').click();
  await page.getByRole("menuitem", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

async function tryLogin(page: Page, email: string, pass: string) {
  await page.goto("/login");
  await page.getByLabel("Correo", { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(pass);
  await page.getByRole("button", { name: "Ingresar" }).click();
}

test("Mi cuenta: cambia el nombre y el correo, y se ingresa con el correo nuevo", { tag: ["@RF01"] }, async ({ page }) => {
  const email = e2eData().accounts.correo;
  const newEmail = email.replace("correo@", "correo.nuevo@");
  await signIn(page, email);
  await page.goto("/dashboard/configuracion/cuenta");
  await page.getByLabel("Nombre").fill("Conrado Andrés");
  await page.getByLabel("Correo electrónico").fill(newEmail);
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await expect(page.getByRole("banner").locator('button[aria-haspopup="menu"]')).toContainText("Conrado Andrés");

  await signOut(page);
  await tryLogin(page, email, password());
  await expect(page.getByText(/Correo o contraseña incorrectos/)).toBeVisible();
  await signIn(page, newEmail);
});

test("Seguridad: cambia la clave, cierra la sesión e ingresa con la nueva; la anterior ya no sirve", { tag: ["@RF01"] }, async ({ page }) => {
  const email = e2eData().accounts.clave;
  const newPassword = "Arrayan!Sur2026";
  await signIn(page, email);
  await page.goto("/dashboard/configuracion/seguridad");
  await page.getByLabel("Contraseña actual").fill(password());
  await page.getByLabel("Nueva contraseña", { exact: true }).fill(newPassword);
  await page.getByLabel("Repite la nueva contraseña").fill(newPassword);
  await page.getByRole("button", { name: "Cambiar contraseña" }).click();
  await expect(page.getByText("Contraseña actualizada.")).toBeVisible();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await tryLogin(page, email, password());
  await expect(page.getByText(/Correo o contraseña incorrectos/)).toBeVisible();
  await signIn(page, email, newPassword);
});

test.describe("como titular de la Corredora E2E", () => {
  test.use({ storageState: sessionOf("titular") });

  test("Datos de la corredora: sube el logo; tipo, RUT y razón social son de solo lectura", { tag: ["@RF01"] }, async ({ page }) => {
    const { organization } = e2eData();
    await page.goto("/dashboard/configuracion/corredora");
    const identity = page.locator("dl").filter({ hasText: "Razón social" });
    await expect(identity).toContainText("Persona jurídica");
    await expect(identity).toContainText(`${organization.name} SpA`);
    await expect(identity).toContainText(/79\.999\.990-[\dK]/);
    await expect(page.getByText("Son la identidad legal de la corredora: para corregirlos, escribe a Nua.")).toBeVisible();
    // No hay campos para cambiarlos.
    await expect(page.getByRole("textbox", { name: /^RUT$|Razón social/ })).toHaveCount(0);

    await page.locator('input[type="file"]').setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
    await expect(page.getByText("Logo actualizado.")).toBeVisible();
    await expect(page.getByRole("img", { name: `Logo de ${organization.name}` })).toBeVisible();
  });
});

test("transfiere la titularidad a un administrador (con su clave) y queda como Administrador", { tag: ["@RF01"] }, async ({ page }) => {
  const scenario = e2eData().scenarios.traspaso;
  // Solo se ofrece a quien ya ingresó alguna vez.
  const heir = await apiAs(scenario.users.admin);
  await signIn(page, scenario.users.titular);
  await page.goto("/dashboard/configuracion/equipo");
  await page.getByRole("row").filter({ hasText: scenario.users.titular }).getByRole("button").first().click();
  await page.getByRole("dialog", { name: "Tatiana Traspaso E2E" }).getByRole("button", { name: "Transferir la titularidad" }).click();

  const panel = page.getByRole("dialog", { name: "Transferir la titularidad" });
  await panel.getByLabel("Nuevo titular").selectOption({ label: "Alberto Heredero E2E · Administrador" });
  await panel.getByLabel("Tu contraseña").fill("no-es-mi-clave");
  await panel.getByRole("button", { name: "Transferir" }).click();
  await expect(panel).toBeVisible(); // con la clave equivocada no se transfiere
  await panel.getByLabel("Tu contraseña").fill(password());
  await panel.getByRole("button", { name: "Transferir" }).click();
  await expect(page.getByText(/Tú quedaste como Administrador\./)).toBeVisible();

  await page.goto("/dashboard/configuracion/cuenta");
  await expect(page.getByText(/Entraste como Tatiana Traspaso E2E/)).toContainText("con el rol Administrador");
  expect((await (await heir.get("/api/users/me/")).json()).role).toBe("MASTER");
});

test("Plan y uso: el plan, el estado y las barras coinciden con la cartera", { tag: ["@RF01"] }, async ({ page }) => {
  await signIn(page, e2eData().scenarios.morosa.users.titular);
  await page.goto("/dashboard/configuracion/plan");
  await expect(page.locator("dt", { hasText: /^Plan$/ }).locator("xpath=following-sibling::dd[1]")).toContainText("Corredora E2E");
  await expect(page.locator("dt", { hasText: /^Estado$/ }).locator("xpath=following-sibling::dd[1]")).toContainText("Pago pendiente");
  const bar = (name: string) => page.getByRole("progressbar", { name }).locator("xpath=..");
  // Dos propiedades de 150 y dos usuarios (titular y corredor) de 6.
  await expect(bar("Propiedades usadas del plan")).toContainText("2 de 150");
  await expect(bar("Usuarios usados del plan")).toContainText("2 de 6");
});
