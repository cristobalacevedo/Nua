import { test, expect, type APIRequestContext } from "@playwright/test";
import { NEEDS_DATA, apiAs, e2eData, hasData, todayInChile, uniqueStamp } from "./support/data";
import { emailOf, sessionOf } from "./support/session";

// Gastos y Riesgo más allá del camino feliz (sección 8.2): los filtros del registro (período, categoría y
// propiedad), la fecha futura rechazada, la lista del Autocomplete visible dentro del panel (DEF-08) y los
// errores de validación del perfil de riesgo (del formulario y del servidor).

test.skip(!hasData(), NEEDS_DATA);
test.use({ storageState: sessionOf("corredor") });

const stamp = uniqueStamp();
const repair = `Reparación del techo ${stamp}`;
const insurance = `Seguro de incendio ${stamp}`;
const paint = `Pintura de la reja ${stamp}`;
let api: APIRequestContext;
const created: string[] = [];

/** AAAA-MM-DD de hace `months` meses (el mismo día, o el último del mes si no existe). */
function monthsAgo(months: number): string {
  const [year, month, day] = todayInChile().split("-").map(Number);
  const last = new Date(Date.UTC(year, month - 1 - months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 - months, Math.min(day, last))).toISOString().slice(0, 10);
}

test.beforeAll(async () => {
  api = await apiAs(emailOf("titular"));
  const { rented, assigned } = e2eData().portfolio.properties;
  for (const [property, description, category, date] of [
    [rented, repair, "Reparación", todayInChile()],
    [rented, insurance, "Seguros", monthsAgo(7)], // dentro de los últimos 12 meses, fuera de los últimos 3
    [assigned, paint, "Mantenimiento", todayInChile()],
  ]) {
    const response = await api.post("/api/expenses/", { data: { property, description, category, amount: 120_000, date } });
    expect(response.ok(), await response.text()).toBeTruthy();
    created.push((await response.json()).id);
  }
});

test.afterAll(async () => {
  for (const id of created) await api.delete(`/api/expenses/${id}/`);
});

test("DEF-27 filtra el registro de gastos por período, categoría y propiedad", { tag: ["@regresion", "@DEF-27", "@RF04", "@RF09"] }, async ({ page }) => {
  const item = (text: string) => page.getByRole("listitem").filter({ hasText: text });
  await page.goto("/dashboard/gastos");
  // Por defecto, los últimos 3 meses.
  await expect(item(repair)).toBeVisible();
  await expect(item(insurance)).toHaveCount(0);

  await page.getByRole("combobox", { name: "Período" }).selectOption({ label: "Últimos 12 meses" });
  await expect(page).toHaveURL(/periodo=12m/);
  await expect(item(insurance)).toBeVisible();
  await expect(item(repair)).toBeVisible();

  await page.getByRole("group", { name: "Filtrar por categoría" }).getByRole("button", { name: /^Seguros/ }).click();
  await expect(item(insurance)).toBeVisible();
  await expect(item(repair)).toHaveCount(0);

  // El filtro de propiedad ofrece las que tienen gastos.
  await page.getByRole("group", { name: "Filtrar por categoría" }).getByRole("button", { name: /^Todas/ }).click();
  await page.getByRole("combobox", { name: "Propiedad" }).selectOption({ label: "Calle Tinta 202" });
  await expect(item(paint)).toBeVisible();
  await expect(item(repair)).toHaveCount(0);
  await page.getByRole("combobox", { name: "Propiedad" }).selectOption({ label: "Av. Libro 101" });
  await expect(item(repair)).toBeVisible();
  await expect(item(paint)).toHaveCount(0);
});

test("DEF-08 la lista de propiedades se ve dentro del panel, y una fecha futura se rechaza", { tag: ["@regresion", "@DEF-08", "@RF04", "@RF09"] }, async ({ page }) => {
  await page.goto("/dashboard/gastos");
  await page.getByRole("button", { name: "Registrar gasto" }).click();
  const form = page.getByRole("dialog", { name: "Registrar gasto" });
  await form.getByRole("combobox", { name: "Propiedad" }).fill("Av. Libro");
  const option = page.getByRole("listbox").getByRole("option", { name: /Av\. Libro 101/ });
  // La lista va en un portal: no queda cortada ni fuera de la pantalla por el panel (DEF-08).
  await expect(option).toBeInViewport();
  await option.click();
  await form.getByLabel("Monto").fill("50000");
  await form.getByLabel("Descripción").fill(`Gasto futuro ${stamp}`);

  const [year, month, day] = todayInChile().split("-").map(Number);
  const tomorrow = new Date(Date.UTC(year, month - 1, day + 1));
  const typed = `${String(tomorrow.getUTCDate()).padStart(2, "0")}/${String(tomorrow.getUTCMonth() + 1).padStart(2, "0")}/${tomorrow.getUTCFullYear()}`;
  await form.getByLabel("Fecha").fill(typed);
  await form.getByLabel("Descripción").click();
  await form.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(form.getByText("La fecha no puede ser futura.")).toBeVisible();
  await expect(form).toBeVisible();
});

test("Riesgo: sin sueldo no evalúa, y una edad fuera de rango la rechaza el servidor", { tag: ["@RF04", "@RF09"] }, async ({ page }) => {
  await page.goto("/dashboard/riesgo");
  // La página parte con el ejemplo «sólido» cuando llegan las opciones del modelo: se espera antes de borrar.
  await expect(page.getByLabel("Sueldo líquido")).not.toHaveValue("");
  // Como lo haría una persona: seleccionar y borrar.
  await page.getByLabel("Sueldo líquido").selectText();
  await page.keyboard.press("Backspace");
  await page.getByRole("button", { name: "Evaluar" }).click();
  await expect(page.getByText("Falta el arriendo o el sueldo.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Resultado" })).toContainText("Completa los datos y presiona Evaluar.");

  await page.getByLabel("Sueldo líquido").fill("1800000");
  await page.getByLabel("Edad", { exact: true }).fill("15"); // sin exact, "Edad" también calza con "Tipo de propiedad"
  await page.getByRole("button", { name: "Evaluar" }).click();
  await expect(page.getByText(/18/).filter({ hasText: /mayor o igual|al menos|mínimo/i })).toBeVisible();
});
