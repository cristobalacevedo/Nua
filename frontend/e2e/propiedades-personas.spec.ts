import { test, expect, request, type APIRequestContext } from "@playwright/test";

// Recorrido de la fase 5 contra la API real: crear un propietario desde el panel de Personas y
// luego una propiedad suya desde el panel de Propiedades (cuatro pasos). Borra lo que crea.
// Requiere el stack levantado.
declare const process: { env: Record<string, string | undefined> };
const EMAIL = process.env.E2E_EMAIL ?? "admin@nua.cl";
const PASSWORD = process.env.E2E_PASSWORD ?? "admin123";
const API_URL = process.env.E2E_API_URL ?? "http://localhost:8000";

const stamp = Date.now().toString().slice(-7);
const name = `Propietaria${stamp}`;
const street = `E2E Cartera ${stamp}`;

/** RUT válido (módulo 11) con puntos y guion. */
function rut(body: number): string {
  let sum = 0;
  let factor = 2;
  for (const digit of String(body).split("").reverse()) {
    sum += Number(digit) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const dv = 11 - (sum % 11);
  return `${body}-${dv === 11 ? "0" : dv === 10 ? "K" : dv}`;
}

let api: APIRequestContext;
const created: { landlord?: string; property?: string } = {};

test.beforeAll(async () => {
  const login = await (
    await request.newContext({ baseURL: API_URL })
  ).post("/api/auth/login/", {
    data: { email: EMAIL, password: PASSWORD },
  });
  const { access } = await login.json();
  api = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Authorization: `Bearer ${access}` } });
});

test.afterAll(async () => {
  if (!api) return;
  if (created.property) await api.delete(`/api/properties/${created.property}/`);
  if (created.landlord) await api.delete(`/api/landlords/${created.landlord}/`);
});

test("crea un propietario y una propiedad suya desde los paneles", { tag: ["@critical", "@RF03", "@RF04"] }, async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Correo", { exact: true }).fill(EMAIL);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  // 1. Nuevo propietario en Personas.
  await page.goto("/dashboard/personas");
  await page.getByRole("button", { name: "Nuevo propietario" }).click();
  const personForm = page.getByRole("dialog", { name: "Nuevo propietario" });
  await personForm.getByLabel("Nombre").fill(name);
  await personForm.getByLabel("Apellidos").fill("Prueba E2E");
  await personForm.getByLabel("RUT").fill(rut(20000000 + Number(stamp)));
  await personForm.getByLabel("Email").fill(`e2e${stamp}@ejemplo.cl`);
  await personForm.getByLabel("Teléfono").fill("+56 9 1111 1111");
  await personForm.getByLabel("Banco").selectOption({ index: 1 });
  await personForm.getByLabel("Tipo de cuenta").selectOption({ index: 1 });
  await personForm.getByLabel("Número de cuenta").fill(stamp);
  await personForm.getByRole("button", { name: "Crear" }).click();

  // Al crearlo se abre su ficha.
  await expect(page).toHaveURL(/persona=[0-9a-f-]{36}/);
  created.landlord = new URL(page.url()).searchParams.get("persona") ?? undefined;
  const personSheet = page.getByRole("dialog", { name: `${name} Prueba E2E` });
  await expect(personSheet).toContainText("No tiene propiedades a su nombre.");
  await personSheet.getByRole("button", { name: "Cerrar" }).click();

  // 2. Nueva propiedad en cuatro pasos.
  await page.goto("/dashboard/propiedades");
  await page.getByRole("button", { name: "Nueva propiedad" }).click();
  const form = page.getByRole("dialog", { name: "Nueva propiedad" });
  await form.getByLabel("Comuna").selectOption({ label: "Santiago" });
  await form.getByLabel("Calle").fill(street);
  await form.getByLabel("Número").fill("100");
  await form.getByLabel("Tipo de propiedad").selectOption({ label: "Departamento" });
  await form.getByLabel("Valor de la propiedad").fill("2150");
  await form.getByLabel("Superficie (m²)").fill("45");
  await form.getByRole("button", { name: "Siguiente" }).click();
  await form.getByLabel("Dormitorios").fill("2");
  await form.getByRole("checkbox", { name: "Balcón" }).check();
  await form.getByRole("button", { name: "Siguiente" }).click();
  await form.getByRole("combobox", { name: "Propietario" }).fill(name);
  await page.getByRole("option", { name: new RegExp(name) }).click();
  await form.getByRole("button", { name: "Siguiente" }).click();
  await expect(form).toContainText(`${street} 100`);
  await form.getByRole("button", { name: "Crear propiedad" }).click();

  // Se abre su ficha: disponible, con el propietario y sin contratos (se puede eliminar).
  await expect(page).toHaveURL(/propiedad=[0-9a-f-]{36}/);
  created.property = new URL(page.url()).searchParams.get("propiedad") ?? undefined;
  const sheet = page.getByRole("dialog", { name: `${street} 100` });
  await expect(sheet).toContainText("Disponible desde el");
  await expect(sheet).toContainText("UF 2.150");
  await expect(sheet).toContainText("Balcón");
  await expect(sheet.getByRole("link", { name: `${name} Prueba E2E` })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Eliminar" })).toBeEnabled();
  await sheet.getByRole("button", { name: "Cerrar" }).click();

  // 3. La propiedad aparece en la cartera y el propietario la tiene a su nombre.
  await page.getByRole("searchbox", { name: "Buscar propiedades" }).fill(street);
  await expect(page.getByRole("row", { name: new RegExp(street) })).toContainText("Disponible");
  await page.goto(`/dashboard/personas?tipo=propietarios&q=${name}`);
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("1 propiedad");

  // 4. Archivarla la saca de la cartera (y del límite del plan); desarchivarla la devuelve.
  await page.goto(`/dashboard/propiedades?propiedad=${created.property}`);
  const toArchive = page.getByRole("dialog", { name: `${street} 100` });
  await toArchive.getByRole("button", { name: "Archivar" }).click();
  await toArchive.getByLabel(/Motivo/).fill("El propietario la vendió");
  await toArchive.getByRole("button", { name: "Archivar" }).click();
  await expect(page.getByText(`${street} 100 quedó archivada.`, { exact: false })).toBeVisible();
  await expect(toArchive).toContainText("Archivada el");
  await expect(toArchive.getByRole("button", { name: "Editar" })).toHaveCount(0);
  await toArchive.getByRole("button", { name: "Cerrar" }).first().click();
  await page.getByRole("searchbox", { name: "Buscar propiedades" }).fill(street);
  await expect(page.getByRole("row", { name: new RegExp(street) })).toHaveCount(0);
  await page.getByRole("button", { name: /^Archivadas/ }).click();
  await page.getByRole("row", { name: new RegExp(street) }).getByRole("button").first().click();
  await toArchive.getByRole("button", { name: "Desarchivar" }).click();
  await expect(page.getByText(`${street} 100 volvió a la cartera.`)).toBeVisible();
});
