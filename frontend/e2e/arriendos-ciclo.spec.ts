import { test, expect, type APIRequestContext } from "@playwright/test";
import { NEEDS_DATA, apiAs, e2eData, hasData, money, rut, todayInChile, uniqueStamp } from "./support/data";
import { emailOf, sessionOf } from "./support/session";

// El contrato más allá del alta (sección 8.2): crear el arrendatario y evaluar su riesgo desde el panel sin
// perder lo escrito (la evaluación queda en el contrato), finalizar y reactivar (y reactivar bloqueado si la
// propiedad se volvió a arrendar), y las cuotas en Pagos por mes, por estado y por contrato.
// "Anular el registro" de un pago no tiene interfaz (solo la API): no está aquí.

test.skip(!hasData(), NEEDS_DATA);

const stamp = uniqueStamp();
let rutBody = 26_000_000 + Number(stamp.slice(-6)) * 3;
const nextRut = () => rut(rutBody++);

interface Ctx {
  api: APIRequestContext;
  town: number;
  type: string;
  bank: number;
  accountType: number;
}

async function context(email: string): Promise<Ctx> {
  const api = await apiAs(email);
  const first = async (path: string) => {
    const data = await (await api.get(path)).json();
    return (Array.isArray(data) ? data : data.results)[0].id;
  };
  return {
    api,
    town: await first("/api/towns/"),
    type: await first("/api/property-types/"),
    bank: await first("/api/banks/"),
    accountType: await first("/api/bank-account-types/"),
  };
}

async function post(api: APIRequestContext, path: string, data: object): Promise<string> {
  const response = await api.post(path, { data });
  expect(response.ok(), `${path}: ${await response.text()}`).toBeTruthy();
  return (await response.json()).id;
}

const newTenant = (ctx: Ctx, name: string) =>
  post(ctx.api, "/api/tenants/", {
    rut: nextRut(), name, surname: "Ciclo E2E", email: `ciclo${stamp}@ejemplo.cl`, phone: "+56911111111",
    bank: ctx.bank, bank_account_type: ctx.accountType, account_num: stamp,
  });

const newProperty = (ctx: Ctx, street: string) =>
  post(ctx.api, "/api/properties/", {
    street_name: street, num1: "9", town: ctx.town, landlord: e2eData().portfolio.landlords.pedro,
    property_type: ctx.type, size: 50, price_clp: 110_000_000,
  });

const monthsAgo = (n: number) => {
  const [year, month] = todayInChile().split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 - n, 1));
  return date.toISOString().slice(0, 7);
};

test.describe("como corredor", () => {
  test.use({ storageState: sessionOf("corredor") });

  test("crea el arrendatario y evalúa su riesgo desde el contrato sin perder lo escrito; la evaluación queda en el contrato", { tag: ["@RF05", "@RF07", "@RF09"] }, async ({ page }) => {
    const ctx = await context(emailOf("corredor"));
    const street = `E2E Riesgo ${stamp}`;
    await newProperty(ctx, street);
    const tenantName = `Nora${stamp}`;

    await page.goto("/dashboard/arriendos");
    await page.getByRole("button", { name: "Nuevo arriendo" }).click();
    const form = page.getByRole("dialog", { name: "Nuevo contrato" });
    await form.getByRole("combobox", { name: "Propiedad disponible" }).fill(street);
    await page.getByRole("option", { name: new RegExp(street) }).click();
    await form.getByLabel("Arriendo mensual").fill("520000");

    // 1. El arrendatario se crea encima del contrato y queda elegido.
    await form.getByRole("button", { name: "Crear arrendatario" }).click();
    const person = page.getByRole("dialog", { name: "Nuevo arrendatario" });
    await person.getByLabel("Nombre").fill(tenantName);
    await person.getByLabel("Apellidos").fill("Postulante E2E");
    await person.getByLabel("RUT").fill(nextRut());
    await person.getByLabel("Email").fill(`nora${stamp}@ejemplo.cl`);
    await person.getByLabel("Teléfono").fill("+56 9 4444 4444");
    await person.getByLabel("Banco").selectOption({ index: 1 });
    await person.getByLabel("Tipo de cuenta").selectOption({ index: 1 });
    await person.getByLabel("Número de cuenta").fill(stamp);
    await person.getByRole("button", { name: "Crear" }).click();
    await expect(person).toHaveCount(0);
    await expect(form.getByRole("combobox", { name: "Arrendatario" })).toHaveValue(new RegExp(tenantName));
    await expect(form.getByLabel("Arriendo mensual")).toHaveValue("$520.000");

    // 2. Su riesgo, con los datos del contrato, y se guarda en su ficha.
    await form.getByRole("button", { name: "Evaluar su riesgo" }).click();
    const risk = page.getByRole("dialog", { name: "Evaluar el riesgo" });
    await expect(risk.getByLabel("Arriendo mensual")).toHaveValue("$520.000");
    await risk.getByLabel("Sueldo líquido").fill("2000000");
    await risk.getByRole("button", { name: "Evaluar" }).click();
    await expect(risk.getByRole("region", { name: "Resultado" })).toContainText("Recomendación");
    await risk.getByRole("button", { name: `Guardar en la ficha de ${tenantName} Postulante E2E` }).click();
    await expect(page.getByText(/Se asocia al contrato al crearlo\./)).toBeVisible();
    await risk.getByRole("button", { name: "Cerrar" }).first().click();
    await expect(risk).toHaveCount(0);

    // 3. Lo escrito en el contrato sigue ahí; al crearlo, la evaluación queda en su ficha.
    await expect(form.getByLabel("Arriendo mensual")).toHaveValue("$520.000");
    await form.getByRole("button", { name: "Crear contrato" }).click();
    await expect(page).toHaveURL(/arriendo=[0-9a-f-]{36}/);
    const sheet = page.getByRole("dialog", { name: `${street} 9` });
    const section = sheet.getByRole("region", { name: "Riesgo de atraso" });
    await expect(section).toContainText("con el modelo LightGBM");
    await expect(section).toContainText(/Bajo|Medio|Alto/);
  });

  test("contrato en UF: cada cuota se cobra con la UF de su vencimiento y, si se paga antes, con la del día del pago", { tag: ["@RF05", "@RF06", "@RF07"] }, async ({ page }) => {
    const ctx = await context(emailOf("corredor"));
    const uf = (await (await ctx.api.get("/api/uf/")).json()).value as number | null;
    test.skip(!uf, "Ninguna fuente pública entrega la UF ahora.");
    const street = `E2E UF ${stamp}`;
    await newProperty(ctx, street);
    const tenantName = `Ulises${stamp}`;
    await newTenant(ctx, tenantName);
    const canon = money(Math.round(15.5 * uf!));

    await page.goto("/dashboard/arriendos?nuevo=1");
    const form = page.getByRole("dialog", { name: "Nuevo contrato" });
    await form.getByRole("combobox", { name: "Propiedad disponible" }).fill(street);
    await page.getByRole("option", { name: new RegExp(street) }).click();
    await form.getByRole("combobox", { name: "Arrendatario" }).fill(tenantName);
    await page.getByRole("option", { name: new RegExp(tenantName) }).click();
    await form.getByLabel("Moneda").selectOption("UF");
    await form.getByLabel("Arriendo mensual").fill("15,5");
    await expect(form.getByText(`${canon} con la UF de hoy`).first()).toBeVisible();
    await form.getByRole("button", { name: "Crear contrato" }).click();
    await expect(page).toHaveURL(/arriendo=[0-9a-f-]{36}/);

    // La ficha muestra el canon en UF y lo que vale hoy.
    const sheet = page.getByRole("dialog", { name: `${street} 9` });
    await expect(sheet).toContainText("UF 15,50");
    await expect(sheet).toContainText(canon);

    // La última cuota todavía no vence: es un estimado y, si se paga hoy, vale la UF de hoy.
    const rental = new URL(page.url()).searchParams.get("arriendo");
    await page.goto(`/dashboard/arriendos/${rental}/pagos`);
    const last = page.locator("tbody tr").last();
    await expect(last).toContainText("estimado");
    await last.getByRole("button", { name: /Registrar/ }).click();
    const payment = page.getByRole("dialog", { name: `${street} 9` }); // "Registrar pago" va sobre el título
    await expect(payment).toContainText("UF 15,50");
    await expect(payment).toContainText(canon);
    await payment.getByRole("button", { name: /Registrar/ }).click();
    await expect(last).toContainText("Pagada el");
    await expect(last).toContainText(canon);
    await expect(last).not.toContainText("estimado");
  });

  test("Pagos: cambia de mes, filtra por estado y muestra las cuotas de un contrato", { tag: ["@RF05", "@RF07", "@RF09"] }, async ({ page }) => {
    const { rental } = e2eData().portfolio;
    const row = page.getByRole("row", { name: /Av\. Libro 101/ });
    // Hace dos meses: la segunda cuota, pagada.
    await page.goto(`/dashboard/pagos?mes=${monthsAgo(2)}`);
    await expect(row).toContainText("Pagada el");
    await page.getByRole("button", { name: /^Atrasadas/ }).click();
    await expect(row).toHaveCount(0);
    await page.getByRole("button", { name: /^Pagadas/ }).click();
    await expect(row).toHaveCount(1);

    // El mes pasado: la tercera, atrasada. Se llega con «‹ mes anterior» desde este mes.
    await page.goto("/dashboard/pagos");
    await page.getByRole("navigation", { name: "Cambiar de mes" }).getByRole("button").first().click();
    await expect(page).toHaveURL(new RegExp(`mes=${monthsAgo(1)}`));
    await page.getByRole("button", { name: /^Atrasadas/ }).click();
    await expect(row).toHaveCount(1);
    await page.getByRole("button", { name: /^Pagadas/ }).click();
    await expect(row).toHaveCount(0);

    // Las doce cuotas del contrato, dos pagadas.
    await page.goto(`/dashboard/arriendos/${rental}/pagos`);
    await expect(page.locator("tbody tr")).toHaveCount(12);
    await expect(page.locator("tbody tr", { hasText: "Pagada el" })).toHaveCount(2);
  });
});

test.describe("como administrador", () => {
  test.use({ storageState: sessionOf("administrador") });

  test("finaliza un contrato (las cuotas que quedan, sin efecto), lo reactiva y no lo reactiva si la propiedad se volvió a arrendar", { tag: ["@RF05", "@RF07", "@RF09"] }, async ({ page }) => {
    const ctx = await context(emailOf("titular"));
    const street = `E2E Ciclo ${stamp}`;
    const property = await newProperty(ctx, street);
    const first = await newTenant(ctx, `Fabián${stamp}`);
    const second = await newTenant(ctx, `Gloria${stamp}`);
    const start = `${todayInChile().slice(0, 7)}-01`;
    const rental = await post(ctx.api, "/api/rentals/", {
      property, tenant: first, price_clp: 400_000, duration_months: 6, start_date: start, is_prorated: false,
    });

    await page.goto(`/dashboard/arriendos?arriendo=${rental}`);
    const sheet = page.getByRole("dialog", { name: `${street} 9` });
    await sheet.getByRole("button", { name: "Finalizar contrato" }).click();
    await expect(sheet).toContainText("¿Finalizar el contrato hoy?");
    await sheet.getByRole("button", { name: "Finalizar", exact: true }).click();
    await expect(page.getByText("Contrato finalizado. La propiedad quedó disponible.")).toBeVisible();
    await expect(sheet).toContainText("sin efecto");

    await sheet.getByRole("button", { name: "Reactivar" }).click();
    await sheet.getByRole("button", { name: "Reactivar" }).last().click();
    await expect(page.getByText("Contrato reactivado.")).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Finalizar contrato" })).toBeVisible();

    // Se finaliza otra vez y la propiedad se arrienda a otra persona: ya no se puede reactivar.
    await sheet.getByRole("button", { name: "Finalizar contrato" }).click();
    await sheet.getByRole("button", { name: "Finalizar", exact: true }).click();
    await expect(sheet.getByRole("button", { name: "Reactivar" })).toBeVisible();
    await post(ctx.api, "/api/rentals/", {
      property, tenant: second, price_clp: 420_000, duration_months: 6, start_date: start, is_prorated: false,
    });
    await page.reload();
    await sheet.getByRole("button", { name: "Reactivar" }).click();
    await sheet.getByRole("button", { name: "Reactivar" }).last().click();
    await expect(page.getByText(/No se puede reactivar el contrato: la propiedad ya tiene otro contrato activo/)).toBeVisible();
  });
});
