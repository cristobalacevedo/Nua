import { test, expect, request, type APIRequestContext, type Page } from "@playwright/test";

// Recorrido de Configuración contra la API real: Equipo (agregar, cambiar el rol y eliminar un
// usuario, y lo que ve un Administrador), Catálogos (agregar y quitar un tipo de propiedad),
// Preferencias (tema y zona horaria) y las reglas de rol con una cuenta sin permisos de
// administración. Se ingresa con el correo. Crea sus propios usuarios y tipos y los borra al final.
declare const process: { env: Record<string, string | undefined> };
const EMAIL = process.env.E2E_EMAIL ?? "admin@nua.cl";
const PASSWORD = process.env.E2E_PASSWORD ?? "admin123";
const API_URL = process.env.E2E_API_URL ?? "http://localhost:8000";

// Cada worker crea sus usuarios: el sufijo al azar evita choques si dos parten en el mismo instante.
const stamp = `${Date.now().toString().slice(-5)}${Math.floor(Math.random() * 100)
  .toString()
  .padStart(2, "0")}`;

/** RUT válido (dígito verificador módulo 11) a partir de un número; único por sufijo y cuenta. */
function rut(body: number): string {
  let sum = 0;
  let factor = 2;
  for (const digit of String(body).split("").reverse()) {
    sum += Number(digit) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const rest = 11 - (sum % 11);
  const dv = rest === 11 ? "0" : rest === 10 ? "K" : String(rest);
  return `${body.toLocaleString("es-CL").replace(/,/g, ".")}-${dv}`;
}
const rutFor = (n: number) => rut(20_000_000 + Number(stamp) * 4 + n);

const PASSWORD_E2E = "Ciruela!Verde27";
const plainUser = { email: `e2eplain${stamp}@ejemplo.cl`, password: PASSWORD_E2E, rut: rutFor(0) };
const adminUser = { email: `e2eadmin${stamp}@ejemplo.cl`, password: PASSWORD_E2E, rut: rutFor(1) };
const prefsUser = { email: `e2eprefs${stamp}@ejemplo.cl`, password: PASSWORD_E2E, rut: rutFor(2) };
const newEmail = `e2enuevo${stamp}@ejemplo.cl`;
const typeName = `Tipo E2E ${stamp}`;

let api: APIRequestContext;

// Un solo worker para este archivo: con fullyParallel, cada worker corría el beforeAll y creaba sus tres
// usuarios, y la corredora de prueba llegaba al cupo de usuarios de su plan (plan_limit).
test.describe.configure({ mode: "default" });

test.beforeAll(async () => {
  const login = await (
    await request.newContext({ baseURL: API_URL })
  ).post("/api/auth/login/", {
    data: { email: EMAIL, password: PASSWORD },
  });
  const { access } = await login.json();
  api = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Authorization: `Bearer ${access}` } });
  const accounts = [
    { ...plainUser, first_name: "Pía", role: "USER" },
    { ...adminUser, first_name: "Andrés", role: "ADMIN" },
    { ...prefsUser, first_name: "Elena", role: "GUEST" },
  ];
  for (const account of accounts) {
    const response = await api.post("/api/users/", { data: { ...account, last_name: `E2E ${stamp}` } });
    expect(response.ok(), await response.text()).toBeTruthy();
  }
});

test.afterAll(async () => {
  if (!api) return;
  const users = (await (await api.get("/api/users/?page_size=500")).json()).results as { id: string; email: string }[];
  for (const u of users.filter((u) => u.email.includes(stamp))) await api.delete(`/api/users/${u.id}/`);
  const types = (await (await api.get("/api/property-types/")).json()) as { id: string; name: string }[];
  for (const t of types.filter((t) => t.name === typeName)) await api.delete(`/api/property-types/${t.id}/`);
});

async function signIn(page: Page, email = EMAIL, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Correo", { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

const rowOf = (page: Page, email: string) => page.getByRole("row").filter({ hasText: email });

test("agrega un usuario al equipo, le cambia el rol y lo elimina", { tag: ["@critical", "@RF01", "@RF04"] }, async ({ page }) => {
  await signIn(page);
  await page.goto("/dashboard/configuracion/equipo");
  await page.getByRole("button", { name: "Agregar usuario" }).click();
  const form = page.getByRole("dialog", { name: "Agregar usuario" });
  await form.getByLabel("Nombre").fill("Rosa");
  await form.getByLabel("Apellidos").fill(`E2E ${stamp}`);
  await form.getByLabel("Correo", { exact: true }).fill(newEmail);
  await form.getByLabel("RUT", { exact: true }).fill(rutFor(3));
  await form.getByLabel("Contraseña inicial").fill("Pradera!Norte58");
  await form.getByRole("button", { name: "Agregar" }).click();
  await expect(page.getByText(`Rosa ya tiene acceso: ingresa con ${newEmail}.`)).toBeVisible();

  const row = rowOf(page, newEmail);
  await expect(row).toContainText("Corredor");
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
  await expect(rowOf(page, newEmail)).toHaveCount(0);
});

test("un Administrador administra rangos menores y ve al titular en solo lectura", { tag: ["@RF01", "@RF04"] }, async ({ page }) => {
  await signIn(page, adminUser.email, adminUser.password);
  await page.goto("/dashboard/configuracion/equipo");
  await expect(page.getByText(/acceso a Nua/)).toContainText(
    "Como Administrador, puedes administrar a quienes tienen un rango menor al tuyo.",
  );

  // El titular de los datos iniciales no se edita desde Equipo.
  await rowOf(page, EMAIL).getByRole("button").first().click();
  const readOnly = page.getByRole("dialog");
  await expect(readOnly).toContainText("Es el titular");
  await expect(readOnly.getByLabel("Nombre")).toBeDisabled();
  await expect(readOnly.getByRole("button", { name: "Guardar cambios" })).toHaveCount(0);
  await readOnly.getByRole("button", { name: "Cerrar" }).last().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Un Corredor sí se edita, y solo con los roles que un Administrador puede asignar.
  await rowOf(page, plainUser.email).getByRole("button").first().click();
  const editable = page.getByRole("dialog", { name: `Pía E2E ${stamp}` });
  await expect(editable.getByRole("button", { name: "Guardar cambios" })).toBeVisible();
  await expect(editable.getByLabel("Rol").locator("option")).toHaveText(["Supervisor", "Corredor", "Invitado"]);
});

test("cambia el tema y la zona horaria en Preferencias", { tag: ["@RF01", "@RF04"] }, async ({ page }) => {
  await signIn(page, prefsUser.email, prefsUser.password);
  await page.goto("/dashboard/configuracion/preferencias");
  await page.getByRole("radio", { name: "Oscuro" }).check();
  await expect(page.locator("html")).toHaveClass(/dark/);
  // La preferencia queda guardada en este navegador.
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByRole("radio", { name: "Oscuro" })).toBeChecked();

  await page.getByRole("combobox", { name: "Zona horaria" }).selectOption("America/Lima");
  await expect(page.getByText("Zona horaria actualizada: Perú (Lima)")).toBeVisible();
  const users = (await (await api.get("/api/users/?page_size=500")).json()).results as { email: string; timezone: string }[];
  expect(users.find((u) => u.email === prefsUser.email)?.timezone).toBe("America/Lima");

  await page.getByRole("radio", { name: "Sistema" }).check();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

test("el invitado solo consulta la cartera", { tag: ["@critical", "@RF01", "@RF04"] }, async ({ page }) => {
  await signIn(page, prefsUser.email, prefsUser.password);
  await page.goto("/dashboard/propiedades");
  await expect(page.getByText("Tu rol es Invitado: solo puedes consultar.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Nueva propiedad" })).toBeDisabled();
  // La API también lo impide.
  const login = await (await request.newContext({ baseURL: API_URL })).post("/api/auth/login/", {
    data: { email: prefsUser.email, password: prefsUser.password },
  });
  const { access } = await login.json();
  const guest = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Authorization: `Bearer ${access}` } });
  expect((await guest.post("/api/landlords/", { data: { name: "No" } })).status()).toBe(403);
});

test("agrega y quita un tipo de propiedad en Catálogos", { tag: ["@RF01", "@RF04"] }, async ({ page }) => {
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

test("sin rol de administración no hay Equipo y los catálogos son de solo lectura", { tag: ["@RF01", "@RF04"] }, async ({ page }) => {
  await signIn(page, plainUser.email, plainUser.password);
  await page.goto("/dashboard/configuracion/equipo");
  await expect(page).toHaveURL(/\/dashboard\/configuracion\/cuenta$/);
  await expect(page.getByText(/Entraste como Pía E2E/)).toContainText("con el rol Corredor");
  // Recién ingresó: el último acceso es de hoy (B8).
  await expect(page.getByText(/^hoy, \d{2}:\d{2}$/)).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Secciones de configuración" });
  await expect(nav.getByRole("link", { name: "Equipo" })).toHaveCount(0);

  await nav.getByRole("link", { name: "Seguridad" }).click();
  await page.getByLabel("Nueva contraseña", { exact: true }).fill("12345678");
  const rules = page.getByRole("list", { name: "Reglas de la contraseña" });
  await expect(rules.getByText(/No puede ser solo números/)).toContainText("No cumple.");
  await expect(page.getByText("Se cierra sola tras")).toBeVisible();
  await expect(page.getByText("7 días sin uso")).toBeVisible();

  await nav.getByRole("link", { name: "Catálogos" }).click();
  await expect(page.getByText("Puedes verlas, pero no cambiarlas.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Quitar/ })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Nuevo tipo de propiedad" })).toHaveCount(0);
});
