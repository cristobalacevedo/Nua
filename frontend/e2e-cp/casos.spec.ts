import { test, expect, request, type APIRequestContext, type Page } from "@playwright/test";

// Ejecución de los casos de prueba funcionales CP-01..CP-21 en la interfaz, con una captura por caso
// (evidencia de la Sumativa 3). Crea sus datos por la API y los borra al final. Corre con la misma
// corredora de e2e_setup que los e2e (playwright.cp.config.ts) y cada noche (etiqueta @cp).
//
// CP-06 (consulta a la base como nua_app sin corredora fijada: ninguna fila) no pasa por la interfaz: es
// organizations/tests_rls.py, RLSTests.test_without_variable_no_row_is_visible, en la suite del backend.
// CP-13 no tiene captura: el formulario de Riesgo solo ofrece las comunas del modelo, así que se prueba la API.
// CP-16 (la UF de respaldo cuando ninguna fuente responde) tampoco tiene una vista: es core/tests_uf.py.
// CP-21 (recordatorio al arrendatario y aviso de cuotas atrasadas por correo) se prueba en notices/tests.py; aquí se
// captura dónde se activan los avisos.
declare const process: { env: Record<string, string | undefined> };
declare const Buffer: { from(data: string): any }; // eslint-disable-line @typescript-eslint/no-explicit-any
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
const adminEmail = `admin.cp${stamp}@ejemplo.cl`;
const feeLandlordName = `PropietarioCP${stamp}`;
const statementName = `cp17-${stamp}.csv`;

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
  // CP-04: un Administrador que intentará asignar su mismo rango.
  created.admin = await post(api, "/api/users/", {
    email: adminEmail, first_name: "Administrador", last_name: "CP", role: "ADMIN", password: guestPassword,
    rut: rut(23500000 + Number(stamp), true),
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
  // CP-17: anular el registro del pago devuelve su abono a "por conciliar"; luego la cartola se puede eliminar.
  if (created.rental) {
    const payments = await (await api.get(`/api/payments/?rental=${created.rental}&page_size=100`)).json();
    for (const payment of payments.results) {
      if (payment.payment_date) await api.patch(`/api/payments/${payment.id}/`, { data: { payment_date: null } });
    }
  }
  const statements = (await (await api.get("/api/bank-statements/?page_size=100")).json()).results ?? [];
  for (const statement of statements.filter((s: { original_name: string }) => s.original_name === statementName)) {
    await api.delete(`/api/bank-statements/${statement.id}/`);
  }
  // CP-20: anulada la liquidación, sus pagos vuelven a ser editables.
  if (created.feeLandlord) {
    const documents = (await (await api.get(`/api/documents/?landlord=${created.feeLandlord}`)).json()).results ?? [];
    for (const document of documents) await api.post(`/api/documents/${document.id}/void/`, { data: { reason: "Fin de la prueba" } });
  }
  for (const rental of [created.rental, created.feeRental].filter(Boolean)) {
    const payments = await (await api.get(`/api/payments/?rental=${rental}&page_size=100`)).json();
    for (const payment of payments.results) {
      if (payment.payment_date) await api.patch(`/api/payments/${payment.id}/`, { data: { payment_date: null } });
    }
    await api.delete(`/api/rentals/${rental}/`);
  }
  if (created.rentalUf) await api.delete(`/api/rentals/${created.rentalUf}/`);
  if (created.assessment) await api.delete(`/api/risk-assessments/${created.assessment}/`);
  if (created.property) await api.delete(`/api/properties/${created.property}/`);
  if (created.feeProperty) await api.delete(`/api/properties/${created.feeProperty}/`);
  if (created.feeTenant) await api.delete(`/api/tenants/${created.feeTenant}/`);
  if (created.feeLandlord) await api.delete(`/api/landlords/${created.feeLandlord}/`);
  if (created.tenant) await api.delete(`/api/tenants/${created.tenant}/`);
  if (created.landlord) await api.delete(`/api/landlords/${created.landlord}/`);
  if (created.guest) await api.delete(`/api/users/${created.guest}/`);
  if (created.admin) await api.delete(`/api/users/${created.admin}/`);
  if (created.otherLandlord) await otherApi.delete(`/api/landlords/${created.otherLandlord}/`);
});

const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });

async function signIn(page: Page, email = EMAIL, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Correo", { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Ingresar" }).click();
}

test("CP-01 ingreso con credenciales válidas (correo en mayúsculas)", { tag: ["@cp", "@RF01"] }, async ({ page }) => {
  await signIn(page, EMAIL.toUpperCase());
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("navigation", { name: "Principal" })).toBeVisible();
  // La captura espera el Resumen cargado: sin esto solo mostraba la cabecera y el indicador de carga.
  await expect(page.getByText("Llevas recaudado")).toBeVisible();
  await shot(page, "CP-01_ingreso_valido");
});

test("CP-02 ingreso con clave incorrecta", { tag: ["@cp", "@RF01"] }, async ({ page }) => {
  await signIn(page, EMAIL, "clave-incorrecta");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("alert").first()).toBeVisible();
  await shot(page, "CP-02_clave_incorrecta");
});

test("CP-03 el Invitado no puede crear una propiedad", { tag: ["@cp", "@RF01"] }, async ({ page }) => {
  await signIn(page, guestEmail, guestPassword);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/dashboard/propiedades");
  await expect(page.getByRole("button", { name: "Nueva propiedad" })).toBeDisabled();
  await expect(page.getByText("Tu rol es Invitado: solo puedes consultar.").first()).toBeVisible();
  await expect(page.getByRole("table").getByRole("row").nth(1)).toBeVisible(); // la lista cargada, no el indicador
  await shot(page, "CP-03_invitado_solo_lectura");
});

test("CP-04 un Administrador no asigna un rol igual o superior al suyo", { tag: ["@cp", "@RF01"] }, async ({ page }) => {
  await signIn(page, adminEmail, guestPassword);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto(`/dashboard/configuracion/equipo?usuario=${created.guest}`);
  const sheet = page.getByRole("dialog", { name: "Invitado CP" });
  // La interfaz solo ofrece los rangos menores...
  await expect(sheet.getByLabel("Rol").locator("option")).toHaveText(["Supervisor", "Corredor", "Invitado"]);
  await page.waitForTimeout(800); // el panel termina de entrar: sin esto la captura lo mostraba cortado
  await shot(page, "CP-04_administrador_rangos_menores");
  // ...y la API rechaza el mismo rango con un error en el campo (400, no 403 como dice el informe): el rol no cambia.
  const adminApi = await apiFor(adminEmail, guestPassword);
  const response = await adminApi.patch(`/api/users/${created.guest}/`, { data: { role: "ADMIN" } });
  expect(response.status()).toBe(400);
  expect(Object.keys(await response.json())).toContain("role");
  const users = (await (await api.get("/api/users/?page_size=500")).json()).results as { id: string; role: string }[];
  expect(users.find((u) => u.id === created.guest)?.role).toBe("GUEST");
});

test("CP-05 un registro de otra corredora no se encuentra", { tag: ["@cp", "@RF02"] }, async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto(`/dashboard/personas?persona=${created.otherLandlord}`);
  await page.waitForTimeout(1500);
  await shot(page, "CP-05_registro_de_otra_corredora");
  const status = (await api.get(`/api/landlords/${created.otherLandlord}/`)).status();
  expect(status).toBe(404);
});

test("CP-07 RUT duplicado en otro formato", { tag: ["@cp", "@RF03"] }, async ({ page }) => {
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

test("CP-08 contrato de 12 meses con su calendario de cuotas", { tag: ["@cp", "@RF05"] }, async ({ page }) => {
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

test("CP-09 la propiedad arrendada ya no se ofrece para otro contrato", { tag: ["@cp", "@RF05"] }, async ({ page }) => {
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

test("CP-11 pago con fecha futura y registro válido", { tag: ["@cp", "@RF07"] }, async ({ page }) => {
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

test("CP-12 no se puede eliminar un contrato con un pago registrado", { tag: ["@cp", "@RF05", "@RF11"] }, async ({ page }) => {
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

test("CP-17 conciliar un abono de la cartola por el RUT del arrendatario", { tag: ["@cp", "@RF07"] }, async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  // La cuota 1 se pagó en CP-11: el abono de hoy, del RUT de la arrendataria, sugiere la cuota 2 (adelantada).
  const today = new Date();
  const day = `${String(today.getDate()).padStart(2, "0")}/${String(today.getMonth() + 1).padStart(2, "0")}/${today.getFullYear()}`;
  const csv = ["Fecha;Descripción;RUT;Abono", `${day};TEF ${tenantName};${rut(tenantRutBody, true)};500.000`, `${day};Intereses CP;;99`].join("\n");
  await page.goto("/dashboard/pagos/conciliacion");
  await page.getByRole("button", { name: "Subir cartola" }).click();
  const panel = page.getByRole("dialog", { name: "Subir cartola" });
  await panel.getByLabel("Archivo de la cartola").setInputFiles({ name: statementName, mimeType: "text/csv", buffer: Buffer.from(csv) });
  await panel.getByRole("button", { name: "Subir y revisar" }).click();
  const credit = page.getByRole("listitem").filter({ hasText: `TEF ${tenantName}` });
  await expect(credit).toContainText("Sugerida por RUT del arrendatario");
  await shot(page, "CP-17a_sugerencia_por_rut");
  await credit.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.getByText(/Pago registrado/)).toBeVisible();
  await page.getByRole("button", { name: /Conciliados/ }).click();
  await expect(page.getByRole("listitem").filter({ hasText: `TEF ${tenantName}` })).toContainText("Conciliado por RUT");
  await shot(page, "CP-17b_abono_conciliado");
  const payments = (await (await api.get(`/api/payments/?rental=${created.rental}&page_size=100`)).json()).results;
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  expect([payments[1].payment_date, payments[1].payment_method]).toEqual([iso, "Transferencia"]);
});

test("CP-10 finalizar un contrato con cuotas pendientes", { tag: ["@cp", "@RF05"] }, async ({ page }) => {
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

// Usa la propiedad que CP-10 dejó disponible.
test("CP-18 contrato pactado en UF con sus cuotas en pesos", { tag: ["@cp", "@RF05", "@RF06"] }, async ({ page }) => {
  const uf = (await (await api.get("/api/uf/")).json()).value as number | null;
  test.skip(!uf, "Ninguna fuente pública entrega la UF ahora.");
  const canon = `$${Math.round(15.5 * uf!).toLocaleString("es-CL").replace(/,/g, ".")}`;
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/dashboard/arriendos?nuevo=1");
  const form = page.getByRole("dialog", { name: "Nuevo contrato" });
  await form.getByRole("combobox", { name: "Propiedad disponible" }).fill(street);
  await page.getByRole("option", { name: new RegExp(street) }).click();
  await form.getByRole("combobox", { name: "Arrendatario" }).fill(tenantName);
  await page.getByRole("option", { name: new RegExp(tenantName) }).click();
  await form.getByLabel("Moneda").selectOption("UF");
  await form.getByLabel("Arriendo mensual").fill("15,5");
  await expect(form.getByText(`${canon} con la UF de hoy`).first()).toBeVisible();
  await shot(page, "CP-18a_canon_en_uf");
  await form.getByRole("button", { name: "Crear contrato" }).click();
  await expect(page).toHaveURL(/arriendo=[0-9a-f-]{36}/);
  created.rentalUf = new URL(page.url()).searchParams.get("arriendo") ?? undefined;
  const sheet = page.getByRole("dialog", { name: `${street} 100` });
  await expect(sheet).toContainText("UF 15,50");
  await expect(sheet).toContainText(canon);
  await page.waitForTimeout(800); // la ficha termina de entrar
  await shot(page, "CP-18b_contrato_en_uf");
  // La última cuota todavía no vence: su monto es un estimado con la UF de hoy.
  await page.goto(`/dashboard/arriendos/${created.rentalUf}/pagos`);
  await expect(page.locator("tbody tr").last()).toContainText("estimado");
  await shot(page, "CP-18c_cuotas_estimadas");
});

// Con su propio propietario y contrato: una cuota de hace dos meses, con la multa ya corriendo.
test("CP-19 pago atrasado con la multa del contrato y su comprobante", { tag: ["@cp", "@RF08"] }, async ({ page }) => {
  const base = await (await api.get(`/api/landlords/${created.landlord}/`)).json();
  const place = await (await api.get(`/api/properties/${created.property}/`)).json();
  const post = async (path: string, data: object) => {
    const response = await api.post(path, { data });
    expect(response.ok(), `${path}: ${await response.text()}`).toBeTruthy();
    return (await response.json()).id as string;
  };
  const person = (name: string, body: number) => ({
    rut: rut(body), name, surname: "Prueba", email: `cobro${stamp}@ejemplo.cl`, phone: "+56911111111",
    bank: base.bank, bank_account_type: base.bank_account_type, account_num: "123450077",
  });
  created.feeLandlord = await post("/api/landlords/", person(feeLandlordName, 23000000 + Number(stamp)));
  created.feeTenant = await post("/api/tenants/", person(`MorosoCP${stamp}`, 24000000 + Number(stamp)));
  created.feeProperty = await post("/api/properties/", {
    street_name: `CP Cobranza ${stamp}`, num1: "200", town: place.town, landlord: created.feeLandlord,
    property_type: place.property_type, size: 50, price_clp: 90_000_000, management_fee_percent: "8",
  });
  const now = new Date();
  created.feeRental = await post("/api/rentals/", {
    property: created.feeProperty, tenant: created.feeTenant, is_uf: false, price_clp: 500_000, duration_months: 12,
    start_date: new Date(Date.UTC(now.getFullYear(), now.getMonth() - 2, 1)).toISOString().slice(0, 10),
    payment_method: "Transferencia", late_fee_type: "fixed", late_fee_value: "20000", late_fee_grace_days: 5,
  });
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto(`/dashboard/arriendos/${created.feeRental}/pagos`);
  const row = page.locator("tbody tr").first();
  await expect(row).toContainText("+ $20.000 de multa");
  await row.getByRole("button", { name: /Registrar/ }).click();
  const payment = page.getByRole("dialog", { name: `CP Cobranza ${stamp} 200` });
  await expect(payment.getByRole("button", { name: "Registrar $520.000" })).toBeEnabled();
  await page.waitForTimeout(800); // el panel termina de entrar
  await shot(page, "CP-19a_multa_por_atraso");
  await payment.getByRole("button", { name: "Registrar $520.000" }).click();
  await expect(row).toContainText("Pagada el");
  const [download] = await Promise.all([page.waitForEvent("download"), row.getByRole("button", { name: "Comprobante" }).click()]);
  await download.saveAs(`${SHOTS}/CP-19_comprobante.pdf`);
  await shot(page, "CP-19b_pago_con_comprobante");
});

test("CP-20 liquidación mensual del propietario", { tag: ["@cp", "@RF08"] }, async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto(`/dashboard/personas?tipo=propietarios&persona=${created.feeLandlord}`);
  const sheet = page.getByRole("dialog", { name: new RegExp(feeLandlordName) });
  await sheet.getByRole("button", { name: "Liquidar un mes" }).click();
  const panel = page.getByRole("dialog").last();
  await expect(panel.getByText("Total a transferir").locator("..")).toContainText("$480.000");
  await page.waitForTimeout(800);
  await shot(page, "CP-20a_liquidacion_antes_de_emitir");
  await panel.getByRole("button", { name: "Emitir liquidación" }).click();
  await expect(page.getByText(/^Liquidación L-\d+ emitida/)).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), sheet.getByRole("button", { name: /^Descargar la liquidación/ }).click()]);
  await download.saveAs(`${SHOTS}/CP-20_liquidacion.pdf`);
  await sheet.getByRole("heading", { name: "Liquidaciones" }).scrollIntoViewIfNeeded();
  await shot(page, "CP-20b_liquidacion_emitida");
  // Lo liquidado queda fijo.
  const [paid] = (await (await api.get(`/api/payments/?rental=${created.feeRental}`)).json()).results;
  const undo = await api.patch(`/api/payments/${paid.id}/`, { data: { payment_date: null } });
  expect(undo.status()).toBe(400);
});

test("CP-21 dónde se activan los avisos de pago", { tag: ["@cp", "@RF12"] }, async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/dashboard/configuracion/corredora");
  const tenants = page.getByRole("switch", { name: /Recordar el vencimiento a los arrendatarios/ });
  await tenants.scrollIntoViewIfNeeded();
  await expect(page.getByRole("switch", { name: /Avisar las cuotas atrasadas/ })).toBeChecked();
  await shot(page, "CP-21_avisos_de_pago");
});

test("CP-13 evaluación con una comuna desconocida", { tag: ["@cp", "@RF09"] }, async () => {
  const response = await api.post("/api/scoring/predict/", {
    data: { comuna: "Comuna Inventada", region: "Metropolitana", monto_arriendo_clp: 450000, sueldo_liquido_clp: 1500000 },
  });
  expect(response.status()).toBe(400);
  expect(JSON.stringify(await response.json())).toMatch(/comuna/i);
});

test("CP-14 evaluar el riesgo y guardarlo en la ficha del arrendatario", { tag: ["@cp", "@RF09"] }, async ({ page }) => {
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

test("CP-15 Resumen con la tasa de recaudación del mes", { tag: ["@cp", "@RF13"] }, async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/CP-15_resumen.png`, fullPage: true });
});
