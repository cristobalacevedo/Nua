import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { NEEDS_DATA, apiAs, hasData, rut, todayInChile, uniqueStamp } from "./support/data";
import { emailOf, sessionOf } from "./support/session";

// La cobranza de punta a punta (RF08 y RF11): la multa pactada en el contrato se suma al registrar un pago
// atrasado, el pago tiene su comprobante en PDF, el mes del propietario se liquida (y lo liquidado queda fijo)
// y el historial del contrato cuenta lo que pasó. Crea su propio propietario, propiedad y contrato.

declare const Buffer: { concat(chunks: Uint8Array[]): { subarray(a: number, b: number): { toString(): string } } };

test.skip(!hasData(), NEEDS_DATA);
test.use({ storageState: sessionOf("titular") });

const stamp = uniqueStamp();
const street = `E2E Cobranza ${stamp}`;
const landlordName = `Olga${stamp}`;
let rutBody = 27_000_000 + Number(stamp.slice(-6)) * 3;

/** El inicio de cada archivo que se descarga: un PDF parte con "%PDF". */
async function downloadHead(page: Page, click: () => Promise<void>): Promise<{ name: string; head: string }> {
  const [download] = await Promise.all([page.waitForEvent("download"), click()]);
  const chunks: Uint8Array[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk as Uint8Array);
  return { name: download.suggestedFilename(), head: Buffer.concat(chunks).subarray(0, 4).toString() };
}

const twoMonthsAgo = () => {
  const [year, month] = todayInChile().split("-").map(Number);
  return new Date(Date.UTC(year, month - 3, 1)).toISOString().slice(0, 10);
};

async function portfolio(api: APIRequestContext) {
  const first = async (path: string) => {
    const data = await (await api.get(path)).json();
    return (Array.isArray(data) ? data : data.results)[0].id;
  };
  const post = async (path: string, data: object): Promise<string> => {
    const response = await api.post(path, { data });
    expect(response.ok(), `${path}: ${await response.text()}`).toBeTruthy();
    return (await response.json()).id;
  };
  const [bank, bank_account_type, town, property_type] = [
    await first("/api/banks/"), await first("/api/bank-account-types/"), await first("/api/towns/"), await first("/api/property-types/"),
  ];
  const person = (name: string) => ({
    rut: rut(rutBody++), name, surname: "Cobranza E2E", email: `cobranza${stamp}@ejemplo.cl`, phone: "+56911111111",
    bank, bank_account_type, account_num: "123450077",
  });
  const landlord = await post("/api/landlords/", person(landlordName));
  const tenant = await post("/api/tenants/", person(`Tito${stamp}`));
  const property = await post("/api/properties/", {
    street_name: street, num1: "9", town, landlord, property_type, size: 50, price_clp: 110_000_000, management_fee_percent: "8",
  });
  const rental = await post("/api/rentals/", {
    property, tenant, is_uf: false, price_clp: 500_000, duration_months: 12, start_date: twoMonthsAgo(), payment_method: "Transferencia",
    late_fee_type: "fixed", late_fee_value: "20000", late_fee_grace_days: 5,
  });
  return { landlord, rental };
}

test("multa, comprobante, liquidación e historial de un pago atrasado", { tag: ["@RF08", "@RF11", "@RF07"] }, async ({ page }) => {
  const { landlord, rental } = await portfolio(await apiAs(emailOf("titular")));

  // 1. La cuota de hace dos meses trae la multa pactada; al registrarla se cobran las dos.
  await page.goto(`/dashboard/arriendos/${rental}/pagos`);
  const row = page.locator("tbody tr").first();
  await expect(row).toContainText("+ $20.000 de multa");
  await row.getByRole("button", { name: /Registrar/ }).click();
  const payment = page.getByRole("dialog", { name: `${street} 9` });
  await expect(payment).toContainText("$20.000 por cuota atrasada, con 5 días de gracia");
  await payment.getByRole("button", { name: "Registrar $520.000" }).click();
  await expect(row).toContainText("Pagada el");
  await expect(row).toContainText("+ $20.000 de multa");

  // 2. Su comprobante es un PDF numerado.
  const receipt = await downloadHead(page, () => row.getByRole("button", { name: "Comprobante" }).click());
  expect(receipt.head).toBe("%PDF");
  expect(receipt.name).toMatch(/^comprobante.*\.pdf$/);

  // 3. La liquidación del mes: arriendo y multa menos la comisión del 8 % sobre el arriendo.
  await page.goto(`/dashboard/personas?tipo=propietarios&persona=${landlord}`);
  const sheet = page.getByRole("dialog", { name: new RegExp(landlordName) });
  await sheet.getByRole("button", { name: "Liquidar un mes" }).click();
  const settle = page.getByRole("dialog").last();
  await expect(settle).toContainText("terminada en 0077");
  await expect(settle.getByText("Total a transferir").locator("..")).toContainText("$480.000");
  await settle.getByRole("button", { name: "Emitir liquidación" }).click();
  await expect(page.getByText(/^Liquidación L-\d+ emitida: \$480\.000\.$/)).toBeVisible();
  const settlement = await downloadHead(page, () => sheet.getByRole("button", { name: /^Descargar la liquidación/ }).click());
  expect(settlement.head).toBe("%PDF");
  expect(settlement.name).toMatch(/^liquidacion-L-\d+\.pdf$/);

  // 4. Lo liquidado queda fijo: anular el registro del pago ya no se puede mientras la liquidación valga.
  const api = await apiAs(emailOf("titular"));
  const [paid] = (await (await api.get(`/api/payments/?rental=${rental}`)).json()).results;
  const undo = () => api.patch(`/api/payments/${paid.id}/`, { data: { payment_date: null } });
  expect((await undo()).status()).toBe(400);
  await sheet.getByRole("button", { name: /^Anular la liquidación/ }).click();
  await sheet.getByLabel("¿Por qué se anula?").fill("Prueba e2e");
  await sheet.getByRole("button", { name: "Anular la liquidación", exact: true }).click();
  await expect(sheet).toContainText("anulada: Prueba e2e");
  expect((await undo()).status()).toBe(200);

  // 5. El historial cuenta la creación, el pago y su anulación.
  await page.goto(`/dashboard/arriendos?arriendo=${rental}`);
  const history = page.getByRole("dialog", { name: `${street} 9` }).getByRole("region", { name: "Historial" });
  await expect(history).toContainText("Se registró el pago de");
  await expect(history).toContainText("Se creó el contrato");
  await expect(history).toContainText("Se anuló");
});
