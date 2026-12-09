import { test, expect, request, type APIRequestContext, type Page } from "@playwright/test";

// Recorrido de la fase 6 contra la API real: registrar un gasto con boleta, verlo y eliminarlo;
// evaluar el riesgo de un postulante y guardarlo en la ficha de un arrendatario (B7). Crea sus
// propios datos (propietario, arrendatario y propiedad) y los borra al final.
declare const process: { env: Record<string, string | undefined> };
// Playwright corre en Node, que tiene Buffer; el tsconfig del frontend no incluye sus tipos.
declare const Buffer: { from(data: string, encoding: "base64"): any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const EMAIL = process.env.E2E_EMAIL ?? "admin@nua.cl";
const PASSWORD = process.env.E2E_PASSWORD ?? "admin123";
const API_URL = process.env.E2E_API_URL ?? "http://localhost:8000";

const stamp = Date.now().toString().slice(-7);
const street = `E2E Gastos ${stamp}`;
const tenantName = `Postulante${stamp}`;
const description = `Cambio de calefont ${stamp}`;
// PNG de 1×1 para la boleta.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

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
const created: { landlord?: string; tenant?: string; property?: string } = {};

test.beforeAll(async () => {
  const login = await (
    await request.newContext({ baseURL: API_URL })
  ).post("/api/auth/login/", {
    data: { email: EMAIL, password: PASSWORD },
  });
  const { access } = await login.json();
  api = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Authorization: `Bearer ${access}` } });
  const first = async (path: string) => {
    const data = await (await api.get(path)).json();
    return (Array.isArray(data) ? data : data.results)[0].id as number | string; // catálogos: número; tipos de propiedad: identificador público
  };
  const [bank, accountType, town, propertyType] = await Promise.all([
    first("/api/banks/"),
    first("/api/bank-account-types/"),
    first("/api/towns/?page_size=1"),
    first("/api/property-types/"),
  ]);
  const person = (name: string, body: number) => ({
    rut: rut(body),
    name,
    surname: "E2E",
    email: `e2e${stamp}@ejemplo.cl`,
    phone: "+56911111111",
    bank,
    bank_account_type: accountType,
    account_num: stamp,
  });
  const post = async (path: string, data: object) => {
    const response = await api.post(path, { data });
    expect(response.ok(), `${path}: ${await response.text()}`).toBeTruthy();
    return (await response.json()).id as string;
  };
  created.landlord = await post("/api/landlords/", person(`Duena${stamp}`, 21000000 + Number(stamp)));
  created.tenant = await post("/api/tenants/", person(tenantName, 31000000 + Number(stamp)));
  created.property = await post("/api/properties/", {
    street_name: street,
    num1: "200",
    town,
    landlord: created.landlord,
    property_type: propertyType,
    size: 50,
    price_uf: "2500.00",
    is_uf: true,
  });
});

test.afterAll(async () => {
  if (!api) return;
  if (created.tenant) {
    const assessments = await (await api.get(`/api/risk-assessments/?person=${created.tenant}&page_size=100`)).json();
    for (const assessment of assessments.results) await api.delete(`/api/risk-assessments/${assessment.id}/`);
  }
  // Borrar la propiedad borra también sus gastos (CASCADE).
  if (created.property) await api.delete(`/api/properties/${created.property}/`);
  if (created.tenant) await api.delete(`/api/tenants/${created.tenant}/`);
  if (created.landlord) await api.delete(`/api/landlords/${created.landlord}/`);
});

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Correo", { exact: true }).fill(EMAIL);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test("registra un gasto con boleta, lo ve en el registro y lo elimina", { tag: ["@critical", "@RF04", "@RF09"] }, async ({ page }) => {
  await signIn(page);
  await page.goto("/dashboard/gastos");
  await page.getByRole("button", { name: "Registrar gasto" }).click();
  const form = page.getByRole("dialog", { name: "Registrar gasto" });
  await form.getByRole("combobox", { name: "Propiedad" }).fill(street);
  await page.getByRole("option", { name: new RegExp(street) }).click();
  await form.getByLabel("Categoría").selectOption("Reparación");
  await form.getByLabel("Monto").fill("185000");
  await form.getByLabel("Descripción").fill(description);
  await form.getByLabel("Boleta o factura").setInputFiles({ name: "boleta.png", mimeType: "image/png", buffer: PNG });
  await form.getByRole("button", { name: "Guardar gasto" }).click();

  // Se abre la ficha del gasto con la boleta.
  await expect(page).toHaveURL(/gasto=[0-9a-f-]{36}/);
  const sheet = page.getByRole("dialog", { name: description });
  await expect(sheet).toContainText("$185.000");
  await expect(sheet.getByRole("img", { name: `Boleta de ${description}` })).toBeVisible();
  await sheet.getByRole("button", { name: "Cerrar" }).click();

  const row = page.getByRole("listitem").filter({ hasText: description });
  await expect(row).toContainText("Boleta");
  await row.getByRole("button", { name: description }).click();
  await page.getByRole("dialog", { name: description }).getByRole("button", { name: "Eliminar gasto" }).click();
  await page.getByRole("dialog", { name: description }).getByRole("button", { name: "Eliminar" }).click();
  await expect(page.getByText("Gasto eliminado.")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: description })).toHaveCount(0);
});

test("evalúa el riesgo de un postulante y lo guarda en su ficha", { tag: ["@critical", "@RF04", "@RF09"] }, async ({ page }) => {
  await signIn(page);
  await page.goto(`/dashboard/riesgo?arrendatario=${created.tenant}`);
  await page.getByRole("button", { name: "riesgoso" }).click();
  await page.getByRole("button", { name: "Evaluar" }).click();
  const result = page.getByRole("region", { name: "Resultado" });
  await expect(result).toContainText("Alto");
  await expect(result).toContainText("Recomendación");
  await expect(result.getByRole("combobox", { name: "Arrendatario" })).toHaveValue(new RegExp(tenantName));
  await result.getByRole("button", { name: "Guardar evaluación" }).click();
  await expect(page.getByText(`Evaluación guardada en la ficha de ${tenantName} E2E.`)).toBeVisible();

  // La ficha del arrendatario muestra la evaluación guardada.
  await page.goto(`/dashboard/personas?tipo=arrendatarios&persona=${created.tenant}`);
  const risk = page.getByRole("dialog").getByRole("region", { name: "Riesgo de atraso" });
  await expect(risk).toContainText("Alto");
  await expect(risk).toContainText("con el modelo LightGBM");
});
