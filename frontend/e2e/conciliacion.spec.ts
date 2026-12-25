import { test, expect, type APIRequestContext } from "@playwright/test";
import { NEEDS_DATA, apiAs, e2eData, hasData, pageAs, rut, uniqueStamp } from "./support/data";
import { textPdf } from "./support/pdf";
import { emailOf, sessionOf } from "./support/session";

// Conciliación por cartola (RF07): se sube una cartola .csv, se confirman las sugerencias (por RUT, con un clic, y
// por código de pago, todas de una vez), se descarta un abono que no es un arriendo y se deshace una conciliación.
// Después, la misma pantalla con una cartola en PDF.
// Crea su propio contrato por la API con un sufijo único y lo deja como estaba al final.

test.skip(!hasData(), NEEDS_DATA);
test.describe.configure({ mode: "serial" });

const stamp = uniqueStamp();
const tenantName = `Conciliada${stamp}`;
const tenantRut = rut(26_000_000 + Number(stamp.slice(-6)));
const price = 400_000 + Number(stamp.slice(-4));
const csvName = `cartola-${stamp}.csv`;
const pdfName = `cartola-${stamp}.pdf`;

let api: APIRequestContext;
const created: { landlord?: string; tenant?: string; property?: string; rental?: string; code?: string; due: string[] } = { due: [] };

// Playwright corre en Node, que tiene Buffer; el tsconfig del frontend no incluye sus tipos.
declare const Buffer: { from(data: string, encoding: "utf-8"): any }; // eslint-disable-line @typescript-eslint/no-explicit-any

const ddmmyyyy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

test.beforeAll(async () => {
  api = await apiAs(emailOf("titular"));
  const first = async (path: string) => {
    const data = await (await api.get(path)).json();
    return (Array.isArray(data) ? data : data.results)[0].id as number | string;
  };
  const [bank, accountType, town, propertyType] = await Promise.all([
    first("/api/banks/"), first("/api/bank-account-types/"), first("/api/towns/?page_size=1"), first("/api/property-types/"),
  ]);
  const person = (name: string, personRut: string) => ({
    rut: personRut, name, surname: "Prueba E2E", email: `conciliacion${stamp}@ejemplo.cl`, phone: "+56911111111",
    bank, bank_account_type: accountType, account_num: stamp,
  });
  const post = async (path: string, data: object) => {
    const response = await api.post(path, { data });
    expect(response.ok(), `${path}: ${await response.text()}`).toBeTruthy();
    return response.json();
  };
  created.landlord = (await post("/api/landlords/", person(`Dueña${stamp}`, rut(27_000_000 + Number(stamp.slice(-6)))))).id;
  created.tenant = (await post("/api/tenants/", person(tenantName, tenantRut))).id;
  created.property = (await post("/api/properties/", {
    street_name: `Conciliación ${stamp}`, num1: "100", town, landlord: created.landlord, property_type: propertyType, size: 50,
    price_clp: 120000000,
  })).id;
  // Un contrato que partió hace dos meses: sus dos primeras cuotas ya vencieron.
  const today = new Date();
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 2, 1)).toISOString().slice(0, 10);
  const rental = await post("/api/rentals/", {
    property: created.property, tenant: created.tenant, price_clp: price, duration_months: 6, start_date: start,
  });
  created.rental = rental.id;
  created.code = rental.payment_code;
  created.due = rental.schedule.map((item: { due_date: string }) => item.due_date);
});

test.afterAll(async () => {
  if (!api) return;
  const statements = (await (await api.get("/api/bank-statements/?page_size=100")).json()).results as { id: string; original_name: string }[];
  for (const statement of statements.filter((s) => [csvName, pdfName].includes(s.original_name))) {
    const movements = (await (await api.get(`/api/bank-movements/?statement=${statement.id}&status=reconciled&page_size=100`)).json()).results;
    for (const movement of movements) await api.post(`/api/bank-movements/${movement.id}/undo/`);
    await api.delete(`/api/bank-statements/${statement.id}/`);
  }
  if (created.rental) await api.delete(`/api/rentals/${created.rental}/`);
  if (created.property) await api.delete(`/api/properties/${created.property}/`);
  if (created.tenant) await api.delete(`/api/tenants/${created.tenant}/`);
  if (created.landlord) await api.delete(`/api/landlords/${created.landlord}/`);
});

function cartola() {
  const [first, second] = created.due;
  const lines = [
    "Banco E2E - Cartola histórica",
    "Fecha;Descripción;RUT;Abonos;Cargos",
    `${ddmmyyyy(first)};TEF de ${tenantName};${tenantRut};${price};`,
    `${ddmmyyyy(second)};Arriendo ${created.code};;${price};`,
    `${ddmmyyyy(second)};Intereses ${stamp};;137;`,
    `${ddmmyyyy(second)};Pago proveedor ${stamp};;;50.000`,
  ];
  return Buffer.from(`${lines.join("\n")}\n`, "utf-8");
}

test.describe("titular", () => {
  test.use({ storageState: sessionOf("titular") });

  test("sube la cartola, confirma por RUT y por código, descarta y deshace", { tag: ["@RF07"] }, async ({ page }) => {
    await page.goto("/dashboard/pagos");
    await page.getByRole("link", { name: "Conciliar cartola" }).click();
    await expect(page).toHaveURL(/\/dashboard\/pagos\/conciliacion/);

    await page.getByRole("button", { name: "Subir cartola" }).click();
    const panel = page.getByRole("dialog", { name: "Subir cartola" });
    await panel.getByLabel("Archivo de la cartola").setInputFiles({ name: csvName, mimeType: "text/csv", buffer: cartola() });
    await panel.getByRole("button", { name: "Subir y revisar" }).click();
    await expect(panel).toBeHidden();
    await expect(page).toHaveURL(/cartola=[0-9a-f-]{36}/);
    await expect(page.getByText(/trae tres abonos/)).toBeVisible();
    await expect(page.getByText(/un cargo omitido/)).toBeVisible();

    // Por RUT: se confirma con un clic.
    const byRut = page.getByRole("listitem").filter({ hasText: `TEF de ${tenantName}` });
    await expect(byRut).toContainText("Sugerida por RUT del arrendatario");
    await byRut.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.getByText(new RegExp(`Pago registrado: .*${tenantName}`))).toBeVisible();
    await expect(byRut).toBeHidden();

    // Por código de pago: "Confirmar … por código o RUT" toma las sugerencias exactas que quedan.
    const byCode = page.getByRole("listitem").filter({ hasText: `Arriendo ${created.code}` });
    await expect(byCode).toContainText("Sugerida por código de pago");
    await page.getByRole("button", { name: /Confirmar (la sugerencia|las \d+ sugerencias) por código o RUT/ }).click();
    await expect(page.getByText("un pago registrado por código o RUT.")).toBeVisible();
    await expect(byCode).toBeHidden();

    // Lo que no calza con ninguna cuota se descarta.
    await page.getByRole("button", { name: /Sin coincidencia/ }).click();
    const interest = page.getByRole("listitem").filter({ hasText: `Intereses ${stamp}` });
    await interest.getByRole("button", { name: "Descartar" }).click();
    await expect(page.getByText("Abono descartado.")).toBeVisible();

    // Las dos cuotas quedaron pagadas con la fecha de su abono, como transferencia.
    const payments = (await (await api.get(`/api/payments/?rental=${created.rental}&page_size=100`)).json()).results;
    expect(payments.slice(0, 2).map((p: { payment_date: string; payment_method: string }) => [p.payment_date, p.payment_method])).toEqual([
      [created.due[0], "Transferencia"],
      [created.due[1], "Transferencia"],
    ]);

    // Deshacer anula el registro del pago y el abono vuelve a revisarse.
    await page.getByRole("button", { name: /Conciliados/ }).click();
    const reconciled = page.getByRole("listitem").filter({ hasText: `TEF de ${tenantName}` });
    await expect(reconciled).toContainText("Conciliado por RUT del arrendatario");
    await reconciled.getByRole("button", { name: "Deshacer" }).click();
    await reconciled.getByRole("button", { name: "Deshacer" }).click();
    await expect(page.getByText(/Conciliación deshecha/)).toBeVisible();
    const after = (await (await api.get(`/api/payments/?rental=${created.rental}&page_size=100`)).json()).results;
    expect(after[0].payment_date).toBeNull();
  });

  test("sube la cartola en PDF del banco y confirma el pago", { tag: ["@RF07"] }, async ({ page }) => {
    const day = created.due[2]; // la cuota de este mes
    const money = (amount: number) => amount.toLocaleString("es-CL");
    const statement = textPdf([
      [40, 0, "ESTADO DE CUENTA"], [40, 1, `Período al ${ddmmyyyy(day)}`],
      [40, 4, "FECHA"], [330, 3, "MONTO CHEQUES"], [430, 3, "MONTO DEPOSITOS"],
      [100, 4, "DETALLE DE TRANSACCION"], [330, 4, "O CARGOS"], [430, 4, "O ABONOS"], [530, 4, "SALDO"],
      [40, 6, ddmmyyyy(day).slice(0, 5)], [100, 6, "TRASPASO DE:CONCILIADA PRUEBA"], [430, 6, money(price)], [530, 6, money(1_000_000 + price)],
      [100, 7, tenantRut], // la glosa sigue en la línea de abajo
      [40, 8, ddmmyyyy(day).slice(0, 5)], [100, 8, "TRASPASO A:FERRETERIA"], [330, 8, "45.000"], [530, 8, money(955_000 + price)],
    ]);
    await page.goto("/dashboard/pagos/conciliacion?subir=1");
    const panel = page.getByRole("dialog", { name: "Subir cartola" });
    await panel.getByLabel("Archivo de la cartola").setInputFiles({ name: pdfName, mimeType: "application/pdf", buffer: statement });
    await panel.getByRole("button", { name: "Subir y revisar" }).click();
    await expect(panel).toBeHidden();
    await expect(page.getByText(/trae un abono/)).toBeVisible();
    await expect(page.getByText(/un cargo omitido/)).toBeVisible();

    const credit = page.getByRole("listitem").filter({ hasText: `TRASPASO DE:CONCILIADA PRUEBA ${tenantRut}` });
    await expect(credit).toContainText("Sugerida por RUT del arrendatario");
    await credit.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.getByText(new RegExp(`Pago registrado: .*${tenantName}`))).toBeVisible();
    const payments = (await (await api.get(`/api/payments/?rental=${created.rental}&page_size=100`)).json()).results;
    expect(payments[2].payment_date).toBe(day);
  });
});

test("el Invitado ve la conciliación sin poder confirmar", { tag: ["@RF07", "@RF01"] }, async ({ browser }) => {
  const context = await browser.newContext({ storageState: sessionOf("invitado") });
  const page = await context.newPage();
  await page.goto("/dashboard/pagos/conciliacion");
  await expect(page.getByRole("heading", { name: "Conciliación" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Subir cartola" })).toBeDisabled();
  await expect(page.getByText("Tu rol es Invitado: solo puedes consultar.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmar" })).toHaveCount(0);
  await context.close();
});

test("un Corredor con solo sus propiedades no la usa", { tag: ["@RF07", "@RF01"] }, async ({ browser }) => {
  const page = await pageAs(browser, e2eData().scenarios.asignada.users.a);
  await page.goto("/dashboard/pagos");
  await expect(page.getByRole("heading", { name: "Pagos" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Conciliar cartola" })).toHaveCount(0);
  await page.goto("/dashboard/pagos/conciliacion");
  await expect(page.getByText(/tu cuenta ve solo las propiedades a tu cargo/)).toBeVisible();
  await page.context().close();
});
