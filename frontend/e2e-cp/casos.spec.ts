import { test, expect, request, type APIRequestContext, type Page } from "@playwright/test";

// Ejecución de los casos de prueba funcionales CP-01..CP-15 en la interfaz, con una captura por caso
// (evidencia de la Sumativa 3). Crea sus datos por la API y los borra al final.
declare const process: { env: Record<string, string | undefined> };
const EMAIL = process.env.E2E_EMAIL ?? "admin@nua.cl";
const PASSWORD = process.env.E2E_PASSWORD ?? "admin123";
const API_URL = process.env.E2E_API_URL ?? "http://localhost:8000";
const OTHER_EMAIL = process.env.E2E_OTHER_EMAIL ?? "beatriz.bravo@ejemplo.cl"; // titular de otra corredora
const SHOTS = process.env.CP_SHOTS ?? "capturas";

test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString().slice(-6);
const street = `CP Calle ${stamp}`;
const tenantName = `ArrendatariaCP${stamp}`;
const guestEmail = `invitado.cp${stamp}@ejemplo.cl`;
const guestPassword = `Invitado!${stamp}x`;

function rut(body: number, dotted = false): string {
  let sum = 0;
  let factor = 2;
  for (const digit of String(body).split("").reverse()) {
    sum += Number(digit) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const dv = 11 - (sum % 11);
  const dvText = dv === 11 ? "0" : dv === 10 ? "K" : String(dv);
  if (!dotted) return `${body}-${dvText}`;
  return `${String(body).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${dvText}`;
}
const tenantRutBody = 22000000 + Number(stamp);

let api: APIRequestContext;
let otherApi: APIRequestContext;
const created: Record<string, string | undefined> = {};

async function apiFor(email: string, password: string) {
  const login = await (await request.newContext({ baseURL: API_URL })).post("/api/auth/login/", { data: { email, password } });
  expect(login.ok(), await login.text()).toBeTruthy();
  const { access } = await login.json();
  return request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Authorization: `Bearer ${access}` } });
}

test.beforeAll(async () => {
  api = await apiFor(EMAIL, PASSWORD);
  otherApi = await apiFor(OTHER_EMAIL, PASSWORD);
  const first = async (ctx: APIRequestContext, path: string) => {
    const data = await (await ctx.get(path)).json();
    return (Array.isArray(data) ? data : data.results)[0].id as number | string;
  };
  const [bank, accountType, town, propertyType] = await Promise.all([
    first(api, "/api/banks/"), first(api, "/api/bank-account-types/"), first(api, "/api/towns/?page_size=1"),
    first(api, "/api/property-types/"),
  ]);
  const person = (name: string, body: number) => ({
    rut: rut(body), name, surname: "Prueba", email: `cp${stamp}@ejemplo.cl`, phone: "+56911111111",
    bank, bank_account_type: accountType, account_num: stamp,
  });
  const post = async (ctx: APIRequestContext, path: string, data: object) => {
    const response = await ctx.post(path, { data });
    expect(response.ok(), `${path}: ${await response.text()}`).toBeTruthy();
    return (await response.json()).id as string;
  };
  created.landlord = await post(api, "/api/landlords/", person(`PropietariaCP${stamp}`, 21000000 + Number(stamp)));
  created.tenant = await post(api, "/api/tenants/", person(tenantName, tenantRutBody));
  created.property = await post(api, "/api/properties/", {
    street_name: street, num1: "100", town, landlord: created.landlord, property_type: propertyType, size: 60,
    price_clp: 145000000,
  });
  created.guest = await post(api, "/api/users/", {
    email: guestEmail, first_name: "Invitado", last_name: "CP", role: "GUEST", password: guestPassword,
    rut: rut(23000000 + Number(stamp), true),
  });
  // Un registro de otra corredora (CP-05): una propietaria de la Corredora B.
  const [obank, oaccount] = await Promise.all([first(otherApi, "/api/banks/"), first(otherApi, "/api/bank-account-types/")]);
  created.otherLandlord = await post(otherApi, "/api/landlords/", {
    rut: rut(24000000 + Number(stamp)), name: `AjenaCP${stamp}`, surname: "B", email: `ajena${stamp}@ejemplo.cl`,
    phone: "+56911111111", bank: obank, bank_account_type: oaccount, account_num: stamp,
  });
});

test.afterAll(async () => {
  if (!api) return;
  if (created.rental) {
    const payments = await (await api.get(`/api/payments/?rental=${created.rental}&page_size=100`)).json();
    for (const payment of payments.results) {
      if (payment.payment_date) await api.patch(`/api/payments/${payment.id}/`, { data: { payment_date: null } });
    }
    await api.delete(`/api/rentals/${created.rental}/`);
  }
  if (created.assessment) await api.delete(`/api/risk-assessments/${created.assessment}/`);
  if (created.property) await api.delete(`/api/properties/${created.property}/`);
  if (created.tenant) await api.delete(`/api/tenants/${created.tenant}/`);
  if (created.landlord) await api.delete(`/api/landlords/${created.landlord}/`);
  if (created.guest) await api.delete(`/api/users/${created.guest}/`);
  if (created.otherLandlord) await otherApi.delete(`/api/landlords/${created.otherLandlord}/`);
});

const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });

async function signIn(page: Page, email = EMAIL, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Correo", { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Ingresar" }).click();
}

test("CP-01 ingreso con credenciales válidas (correo en mayúsculas)", async ({ page }) => {
  await signIn(page, EMAIL.toUpperCase());
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("navigation", { name: "Principal" })).toBeVisible();
  // La captura espera el Resumen cargado: sin esto solo mostraba la cabecera y el indicador de carga.
  await expect(page.getByText("Llevas recaudado")).toBeVisible();
  await shot(page, "CP-01_ingreso_valido");
});

test("CP-02 ingreso con clave incorrecta", async ({ page }) => {
  await signIn(page, EMAIL, "clave-incorrecta");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("alert").first()).toBeVisible();
  await shot(page, "CP-02_clave_incorrecta");
});

test("CP-03 el Invitado no puede crear una propiedad", async ({ page }) => {
  await signIn(page, guestEmail, guestPassword);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/dashboard/propiedades");
  await expect(page.getByRole("button", { name: "Nueva propiedad" })).toBeDisabled();
  await expect(page.getByText("Tu rol es Invitado: solo puedes consultar.").first()).toBeVisible();
  await expect(page.getByRole("table").getByRole("row").nth(1)).toBeVisible(); // la lista cargada, no el indicador
  await shot(page, "CP-03_invitado_solo_lectura");
});

test("CP-05 un registro de otra corredora no se encuentra", async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto(`/dashboard/personas?persona=${created.otherLandlord}`);
  await page.waitForTimeout(1500);
  await shot(page, "CP-05_registro_de_otra_corredora");
  const status = (await api.get(`/api/landlords/${created.otherLandlord}/`)).status();
  expect(status).toBe(404);
});

test("CP-07 RUT duplicado en otro formato", async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/dashboard/personas?nuevo=arrendatario");
  const form = page.getByRole("dialog");
  await form.getByLabel("RUT").fill(rut(tenantRutBody, true));
  await form.getByLabel("Nombre").fill("Duplicada");
  await form.getByLabel("Apellidos").fill("Prueba");
  await form.getByLabel("Email").fill(`dup${stamp}@ejemplo.cl`);
  await form.getByLabel("Teléfono").fill("+56911111111");
  await form.getByLabel("Banco").selectOption({ index: 1 });
  await form.getByLabel("Tipo de cuenta").selectOption({ index: 1 });
  await form.getByLabel("Número de cuenta").fill("123");
  await form.getByRole("button", { name: "Crear" }).click();
  await expect(form.getByText(/RUT/i).last()).toBeVisible();
  await page.waitForTimeout(800);
  await shot(page, "CP-07_rut_duplicado");
});

test("CP-08 contrato de 12 meses con su calendario de cuotas", async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/dashboard/arriendos");
  await page.getByRole("button", { name: "Nuevo arriendo" }).click();
  const form = page.getByRole("dialog", { name: "Nuevo contrato" });
  await form.getByRole("combobox", { name: "Propiedad disponible" }).fill(street);
  await page.getByRole("option", { name: new RegExp(street) }).click();
  await form.getByRole("combobox", { name: "Arrendatario" }).fill(tenantName);
  await page.getByRole("option", { name: new RegExp(tenantName) }).click();
  await form.getByLabel("Arriendo mensual").fill("500000");
  await form.getByLabel("Duración").selectOption("12");
  await expect(form.getByText("Total del contrato").locator("xpath=following-sibling::*[1]")).toHaveText("$6.000.000");
  await shot(page, "CP-08a_vista_previa_cuotas");
  await form.getByRole("button", { name: "Crear contrato" }).click();
  await expect(page).toHaveURL(/arriendo=[0-9a-f-]{36}/);
  created.rental = new URL(page.url()).searchParams.get("arriendo") ?? undefined;
  const sheet = page.getByRole("dialog", { name: `${street} 100` });
  await expect(sheet).toContainText("0 de 12 pagadas");
  await expect(sheet.getByText("Sin evaluación guardada.")).toBeVisible(); // el riesgo ya cargado
  await page.waitForTimeout(800); // la ficha termina de entrar
  await shot(page, "CP-08b_contrato_creado");
});

test("CP-09 la propiedad arrendada ya no se ofrece para otro contrato", async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/dashboard/arriendos");
  await page.getByRole("button", { name: "Nuevo arriendo" }).click();
  const form = page.getByRole("dialog", { name: "Nuevo contrato" });
  await form.getByRole("combobox", { name: "Propiedad disponible" }).fill(street);
  await page.waitForTimeout(1200);
  await expect(page.getByRole("option", { name: new RegExp(street) })).toHaveCount(0);
  await shot(page, "CP-09_propiedad_arrendada_no_disponible");
  // Y la API rechaza el segundo contrato aunque se intente directo.
  const response = await api.post("/api/rentals/", {
    data: { property: created.property, tenant: created.tenant, price_clp: 500000, duration_months: 12,
            start_date: new Date().toISOString().slice(0, 10) },
  });
  expect(response.status()).toBe(400);
});

test("CP-11 pago con fecha futura y registro válido", async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/dashboard/pagos");
  const row = page.getByRole("row", { name: new RegExp(street) }).first();
  await row.getByRole("button", { name: /Registrar/ }).click();
  const panel = page.getByRole("dialog", { name: `${street} 100` });
  const tomorrow = new Date(Date.now() + 86_400_000);
  const dd = String(tomorrow.getDate()).padStart(2, "0");
  const mm = String(tomorrow.getMonth() + 1).padStart(2, "0");
  const date = panel.getByPlaceholder("dd/mm/aaaa");
  await date.fill(`${dd}/${mm}/${tomorrow.getFullYear()}`);
  await date.press("Tab");
  await panel.getByRole("button", { name: /Registrar \$/ }).click();
  await page.waitForTimeout(800);
  await shot(page, "CP-11a_pago_fecha_futura");
  // Con la fecha de hoy el pago se registra.
  const today = new Date();
  await date.fill(`${String(today.getDate()).padStart(2, "0")}/${String(today.getMonth() + 1).padStart(2, "0")}/${today.getFullYear()}`);
  await date.press("Tab");
  await panel.getByRole("button", { name: /Registrar \$/ }).click();
  await expect(page.getByText(/Pago registrado/)).toBeVisible();
  await shot(page, "CP-11b_pago_registrado");
});

test("CP-12 no se puede eliminar un contrato con un pago registrado", async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto(`/dashboard/arriendos?arriendo=${created.rental}`);
  const sheet = page.getByRole("dialog", { name: `${street} 100` });
  await expect(sheet.getByRole("button", { name: "Eliminar" })).toBeDisabled();
  await expect(sheet.getByText(/No se puede eliminar: tiene un pago registrado/)).toBeVisible();
  await shot(page, "CP-12_eliminar_bloqueado");
  const response = await api.delete(`/api/rentals/${created.rental}/`);
  expect(response.status()).toBe(400);
});

test("CP-10 finalizar un contrato con cuotas pendientes", async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto(`/dashboard/arriendos?arriendo=${created.rental}`);
  const sheet = page.getByRole("dialog", { name: `${street} 100` });
  await sheet.getByRole("button", { name: "Finalizar contrato" }).click();
  await shot(page, "CP-10a_confirmar_finalizar");
  await sheet.getByRole("button", { name: "Finalizar", exact: true }).click();
  await expect(sheet.getByRole("button", { name: "Reactivar" })).toBeVisible();
  await page.waitForTimeout(800);
  await shot(page, "CP-10b_contrato_finalizado");
});

test("CP-14 evaluar el riesgo y guardarlo en la ficha del arrendatario", async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto(`/dashboard/riesgo?arrendatario=${created.tenant}`);
  await page.getByRole("button", { name: "Evaluar", exact: true }).click();
  const save = page.getByRole("button", { name: "Guardar evaluación" });
  await expect(save).toBeEnabled();
  await save.click();
  await page.waitForTimeout(1500);
  await shot(page, "CP-14_riesgo_guardado");
  const saved = await (await api.get(`/api/risk-assessments/?person=${created.tenant}`)).json();
  expect(saved.results.length).toBe(1);
  expect(saved.results[0].model_version).toBeTruthy();
  created.assessment = saved.results[0].id;
});

test("CP-15 Resumen con la tasa de recaudación del mes", async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/CP-15_resumen.png`, fullPage: true });
});
