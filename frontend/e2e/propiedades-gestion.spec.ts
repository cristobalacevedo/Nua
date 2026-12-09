import { test, expect, type APIRequestContext } from "@playwright/test";
import { NEEDS_DATA, apiAs, e2eData, hasData, uniqueStamp } from "./support/data";
import { emailOf, sessionOf } from "./support/session";

// Propiedades más allá del alta (sección 8.2): editar en cuatro pasos en UF y en pesos (DEF-11), fotos,
// archivar y eliminar con y sin contratos, y reasignar en lote con los filtros. Las propiedades que se
// cambian las crea cada prueba con un sufijo único (y las borra al final); las del contrato son de la cartera
// de e2e_setup.

test.skip(!hasData(), NEEDS_DATA);

// Playwright corre en Node, que tiene Buffer; el tsconfig del frontend no incluye sus tipos.
declare const Buffer: { from(data: string, encoding: "base64"): any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const stamp = uniqueStamp();
let titular: APIRequestContext;
let types: Record<string, string>;
const created: string[] = [];

test.beforeAll(async () => {
  titular = await apiAs(emailOf("titular"));
  const list = (await (await titular.get("/api/property-types/")).json()) as { id: string; name: string }[];
  types = Object.fromEntries(list.map((t) => [t.name, t.id]));
});

test.afterAll(async () => {
  for (const id of created) await titular.delete(`/api/properties/${id}/`);
});

/** Una propiedad nueva de Lorena (cartera de e2e_setup), creada por `api` (queda a cargo de esa cuenta). */
async function newProperty(api: APIRequestContext, street: string, extra: Record<string, unknown> = {}) {
  const towns = await (await api.get("/api/towns/")).json(); // los catálogos no se paginan
  const town = (Array.isArray(towns) ? towns : towns.results)[0].id;
  const response = await api.post("/api/properties/", {
    data: {
      street_name: street, num1: "7", town, landlord: e2eData().portfolio.landlords.lorena,
      property_type: types.Departamento, size: 55, price_clp: 90_000_000, ...extra,
    },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const id = (await response.json()).id as string;
  created.push(id);
  return id;
}

test.describe("como corredor", () => {
  test.use({ storageState: sessionOf("corredor") });

  test("DEF-11 edita el valor en UF y después en pesos, en los cuatro pasos, y la ficha muestra lo ingresado", { tag: ["@regresion", "@DEF-11", "@RF04"] }, async ({ page }) => {
    const street = `E2E Edicion ${stamp}`;
    const id = await newProperty(await apiAs(emailOf("corredor")), street);
    await page.goto(`/dashboard/propiedades?propiedad=${id}`);
    const sheet = page.getByRole("dialog", { name: `${street} 7` });
    await expect(sheet).toContainText("$90.000.000");

    for (const [currency, typed, shown] of [
      ["UF", "2500", "UF 2.500"],
      ["CLP", "95000000", "$95.000.000"],
    ] as const) {
      await sheet.getByRole("button", { name: "Editar" }).click();
      const form = page.getByRole("dialog", { name: `Editar ${street} 7` });
      await form.getByLabel("Moneda").selectOption(currency);
      await form.getByLabel("Valor de la propiedad").fill(typed);
      await form.getByLabel("Superficie (m²)").fill("58");
      for (let step = 0; step < 3; step++) await form.getByRole("button", { name: "Siguiente" }).click();
      await expect(form).toContainText(shown);
      await form.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(form).toHaveCount(0);
      // Lo ingresado se muestra tal cual: los pesos no se recalculan desde la UF (DEF-11).
      await expect(sheet).toContainText(shown);
      await expect(sheet).toContainText("58 m²");
    }
  });

  test("agrega una foto a la propiedad y la quita", { tag: ["@RF04"] }, async ({ page }) => {
    const street = `E2E Fotos ${stamp}`;
    const id = await newProperty(await apiAs(emailOf("corredor")), street);
    await page.goto(`/dashboard/propiedades?propiedad=${id}`);
    const sheet = page.getByRole("dialog", { name: `${street} 7` });
    await expect(sheet).toContainText("Sin fotos todavía.");
    await sheet.locator('input[type="file"]').setInputFiles({ name: "frente.png", mimeType: "image/png", buffer: PNG });
    await expect(page.getByText("Foto agregada.")).toBeVisible();
    await expect(sheet.getByRole("img", { name: `Foto de ${street} 7` })).toBeVisible();
    await expect(sheet).toContainText("1 foto");
    await sheet.getByRole("button", { name: "Quitar" }).click();
    await expect(sheet).toContainText("Sin fotos todavía.");
  });
});

test.describe("como administrador", () => {
  test.use({ storageState: sessionOf("administrador") });

  test("con un contrato vigente no se archiva ni se elimina, y lo explica", { tag: ["@RF04"] }, async ({ page }) => {
    await page.goto(`/dashboard/propiedades?propiedad=${e2eData().portfolio.properties.rented}`);
    const sheet = page.getByRole("dialog", { name: "Av. Libro 101" });
    await expect(sheet.getByRole("button", { name: "Archivar" })).toBeDisabled();
    await expect(sheet.getByRole("button", { name: "Eliminar" })).toBeDisabled();
    await expect(sheet).toContainText(/No se puede archivar: tiene un contrato vigente hasta el /);
    await expect(sheet).toContainText("No se puede eliminar: tiene un contrato asociado.");
  });

  test("elimina una propiedad sin contratos", { tag: ["@RF04"] }, async ({ page }) => {
    const street = `E2E Eliminar ${stamp}`;
    const id = await newProperty(titular, street);
    await page.goto(`/dashboard/propiedades?propiedad=${id}`);
    const sheet = page.getByRole("dialog", { name: `${street} 7` });
    await sheet.getByRole("button", { name: "Eliminar" }).click();
    await expect(sheet).toContainText("¿Eliminar la propiedad y sus fotos? Esta acción no se puede deshacer.");
    await sheet.getByRole("button", { name: "Eliminar" }).click();
    await expect(page.getByText("Propiedad eliminada.")).toBeVisible();
    await page.getByRole("searchbox", { name: "Buscar propiedades" }).fill(street);
    await expect(page.getByRole("row", { name: new RegExp(street) })).toHaveCount(0);
  });
});

test.describe("como supervisor", () => {
  test.use({ storageState: sessionOf("supervisor") });

  test("filtra por tipo y «Sin corredor», y reasigna en lote al corredor", { tag: ["@RF04"] }, async ({ page }) => {
    const street = `E2E Lote ${stamp}`;
    const house = await newProperty(titular, `${street} Casa`, { property_type: types.Casa });
    const flat = await newProperty(titular, `${street} Depto`);
    // Sin corredor a cargo (como las anteriores a la fase 2).
    for (const id of [house, flat]) await titular.patch(`/api/properties/${id}/`, { data: { agent: null } });

    await page.goto(`/dashboard/propiedades?q=${encodeURIComponent(street)}`);
    const rows = page.getByRole("row", { name: new RegExp(street) });
    await expect(rows).toHaveCount(2);
    await page.getByRole("combobox", { name: "Tipo de propiedad" }).selectOption({ label: "Casa" });
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Casa");
    await page.getByRole("combobox", { name: "Tipo de propiedad" }).selectOption({ label: "Todos los tipos" });
    await page.getByRole("button", { name: /^Sin corredor/ }).click();
    await expect(rows).toHaveCount(2);

    await page.getByRole("checkbox", { name: `Seleccionar ${street} Casa 7` }).check();
    await page.getByRole("checkbox", { name: `Seleccionar ${street} Depto 7` }).check();
    const bulk = page.getByRole("region", { name: "Reasignar en lote" });
    await expect(bulk).toContainText("dos seleccionadas");
    await bulk.getByRole("combobox", { name: "Reasignar a" }).selectOption({ label: "Camilo Corredor E2E · Corredor" });
    await bulk.getByRole("button", { name: "Reasignar" }).click();
    await expect(page.getByText("Dos propiedades quedaron a cargo de Camilo Corredor E2E.")).toBeVisible();
    await expect(rows).toHaveCount(0); // ya no están sin corredor

    await page.getByRole("button", { name: /^Todas/ }).click();
    await page.getByRole("combobox", { name: "Corredor a cargo" }).selectOption({ label: "Camilo Corredor E2E" });
    await expect(rows).toHaveCount(2);
  });
});
