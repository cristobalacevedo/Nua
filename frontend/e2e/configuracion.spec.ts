import { test, expect, request, type APIRequestContext, type Page } from "@playwright/test";

// Recorrido de la fase 7 contra la API real: Equipo (agregar, cambiar el rol y eliminar un
// usuario), Catálogos (agregar y quitar un tipo de propiedad) y las reglas de rol con una cuenta
// sin permisos de administración. Crea sus propios usuarios y tipos y los borra al final.
declare const process: { env: Record<string, string | undefined> };
const USERNAME = process.env.E2E_USERNAME ?? "admin";
const PASSWORD = process.env.E2E_PASSWORD ?? "admin123";
const API_URL = process.env.E2E_API_URL ?? "http://localhost:8000";

const stamp = Date.now().toString().slice(-7);
const plainUser = { username: `e2eplain${stamp}`, password: "Ciruela!Verde27" };
const newUsername = `e2enuevo${stamp}`;
const typeName = `Tipo E2E ${stamp}`;

let api: APIRequestContext;

test.beforeAll(async () => {
  const login = await (
    await request.newContext({ baseURL: API_URL })
  ).post("/api/auth/login/", {
    data: { username: USERNAME, password: PASSWORD },
  });
  const { access } = await login.json();
  api = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Authorization: `Bearer ${access}` } });
  const response = await api.post("/api/users/", {
    data: { ...plainUser, first_name: "Pía", last_name: `E2E ${stamp}`, email: `pia${stamp}@ejemplo.cl`, role: "USER" },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
});

test.afterAll(async () => {
  if (!api) return;
  const users = (await (await api.get("/api/users/?page_size=500")).json()).results as { id: number; username: string }[];
  for (const u of users.filter((u) => u.username.endsWith(stamp))) await api.delete(`/api/users/${u.id}/`);
  const types = (await (await api.get("/api/property-types/")).json()) as { id: number; name: string }[];
  for (const t of types.filter((t) => t.name === typeName)) await api.delete(`/api/property-types/${t.id}/`);
});

async function signIn(page: Page, username = USERNAME, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Usuario", { exact: true }).fill(username);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test("agrega un usuario al equipo, le cambia el rol y lo elimina", async ({ page }) => {
  await signIn(page);
  await page.goto("/dashboard/configuracion/equipo");
  await page.getByRole("button", { name: "Agregar usuario" }).click();
  const form = page.getByRole("dialog", { name: "Agregar usuario" });
  await form.getByLabel("Nombre").fill("Rosa");
  await form.getByLabel("Apellidos").fill(`E2E ${stamp}`);
  await form.getByLabel("Correo electrónico").fill(`rosa${stamp}@ejemplo.cl`);
  await form.getByLabel("Usuario").fill(newUsername);
  await form.getByLabel("Contraseña inicial").fill("Pradera!Norte58");
  await form.getByRole("button", { name: "Agregar" }).click();
  await expect(page.getByText("Rosa ya tiene acceso.")).toBeVisible();

  const row = page.getByRole("row").filter({ hasText: newUsername });
  await expect(row).toContainText("Usuario");
  await expect(row).toContainText("todavía no ingresa");
  await row.getByRole("button", { name: `Rosa E2E ${stamp}` }).click();
  const sheet = page.getByRole("dialog", { name: `Rosa E2E ${stamp}` });
  await sheet.getByLabel("Rol").selectOption("GUEST");
  await sheet.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await expect(row).toContainText("Invitado");

  await row.getByRole("button", { name: `Rosa E2E ${stamp}` }).click();
  await sheet.getByRole("button", { name: "Eliminar" }).click();
  await expect(sheet).toContainText("Perderá el acceso de inmediato.");
  await sheet.getByRole("button", { name: "Eliminar" }).click();
  await expect(page.getByText("Usuario eliminado.")).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: newUsername })).toHaveCount(0);
});

test("agrega y quita un tipo de propiedad en Catálogos", async ({ page }) => {
  await signIn(page);
  await page.goto("/dashboard/configuracion/catalogos");
  await page.getByRole("textbox", { name: "Nuevo tipo de propiedad" }).fill(typeName);
  await page.getByRole("button", { name: "Agregar" }).click();
  await expect(page.getByText(`Se agregó «${typeName}».`)).toBeVisible();
  const item = page.getByRole("listitem").filter({ hasText: typeName });
  await expect(item).toContainText("sin uso");
  await item.getByRole("button", { name: `Quitar ${typeName}` }).click();
  await expect(page.getByText(`Se quitó «${typeName}».`)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: typeName })).toHaveCount(0);
});

test("sin rol de administración no hay Equipo y los catálogos son de solo lectura", async ({ page }) => {
  await signIn(page, plainUser.username, plainUser.password);
  await page.goto("/dashboard/configuracion/equipo");
  await expect(page).toHaveURL(/\/dashboard\/configuracion\/cuenta$/);
  await expect(page.getByText(/Entraste como Pía E2E/)).toContainText("con el rol Usuario");
  // Recién ingresó: el último acceso es de hoy (B8).
  await expect(page.getByText(/^hoy, \d{2}:\d{2}$/)).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Secciones de configuración" });
  await expect(nav.getByRole("link", { name: "Equipo" })).toHaveCount(0);

  await nav.getByRole("link", { name: "Seguridad" }).click();
  await page.getByLabel("Nueva contraseña", { exact: true }).fill("12345678");
  const rules = page.getByRole("list", { name: "Reglas de la contraseña" });
  await expect(rules.getByText(/No puede ser solo números/)).toContainText("No cumple.");
  await expect(page.getByText("Duración de la sesión")).toBeVisible();

  await nav.getByRole("link", { name: "Catálogos" }).click();
  await expect(page.getByText("Puedes verlas, pero no cambiarlas.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Quitar/ })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Nuevo tipo de propiedad" })).toHaveCount(0);
});
