import { test, expect, type Locator, type Page } from "@playwright/test";
import { NEEDS_DATA, e2eData, hasData, money, todayInChile } from "./support/data";
import { signIn } from "./support/session";

// El Resumen con las cifras exactas de una cartera conocida (sección 8.2): la "Corredora E2E Resumen" de
// e2e_setup, que ninguna otra prueba toca. Todas sus cuotas vencen el día 1:
// - Av. Recaudo 11 (de la titular): $500.000 desde hace dos meses, con las tres cuotas pagadas (la de este
//   mes, el día 1);
// - Calle Cobro 22 (del corredor Rodrigo): $300.000 desde el mes pasado, con la cuota de este mes sin pagar;
// - Pasaje Cartera 33: disponible; y un gasto de $40.000 el día 1.

test.skip(!hasData(), NEEDS_DATA);

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const today = todayInChile();
const monthIndex = Number(today.slice(5, 7)) - 1;
const monthAgo = (n: number) => MONTHS[(monthIndex - n + 12) % 12];
// El día 1 la cuota de este mes vence hoy: todavía no está atrasada.
const overdueToday = Number(today.slice(8, 10)) > 1;

/** El valor de una fila "Etiqueta ····· valor" de una lista con puntos guía. */
const leader = (scope: Locator, label: string) =>
  scope.locator("dt", { hasText: new RegExp(`^${label}$`) }).locator("xpath=following-sibling::dd[1]");

async function openSummary(page: Page) {
  await signIn(page, e2eData().scenarios.resumen.users.titular);
  await expect(page.getByRole("heading", { name: new RegExp(MONTHS[monthIndex], "i") })).toBeVisible();
}

test("las cifras del mes, la cartera, lo por cobrar, los movimientos y los 12 meses coinciden con la cartera", { tag: ["@RF13", "@RF12"] }, async ({ page }) => {
  await openSummary(page);

  const intro = page.getByText(/Llevas recaudado/);
  await expect(intro).toContainText(`Llevas recaudado ${money(500_000)} de los ${money(800_000)} que se esperan este mes.`);
  await expect(intro).toContainText(overdueToday ? "Queda un arriendo por cobrar y ya está atrasado." : "Queda un arriendo por cobrar");

  const portfolio = page.getByRole("region", { name: "Cartera" });
  await expect(leader(portfolio, "Propiedades")).toHaveText("3");
  await expect(leader(portfolio, "Arrendadas")).toHaveText("2");
  await expect(leader(portfolio, "Disponibles")).toHaveText("1");
  await expect(leader(portfolio, "Ocupación")).toHaveText(/^66,7\s%$/);
  await expect(leader(portfolio, "Propietarios")).toHaveText("1");

  // Por cobrar: solo la cuota de Calle Cobro 22.
  const receivables = page.getByRole("region", { name: "Por cobrar" });
  await expect(receivables.locator("tbody tr")).toHaveCount(1);
  await expect(receivables.locator("tbody tr")).toContainText("Calle Cobro 22");
  await expect(receivables.locator("tbody tr")).toContainText("Ramón Pendiente E2E");
  await expect(receivables.locator("tbody tr")).toContainText(money(300_000));
  await expect(receivables.getByText(`Total por cobrar en ${MONTHS[monthIndex]}`).locator("xpath=..")).toContainText(money(300_000));

  // Movimientos del mes: el pago del día 1 y el gasto.
  const movements = page.getByRole("region", { name: "Movimientos" });
  await expect(movements).toContainText("Pago de arriendo");
  await expect(movements).toContainText("Av. Recaudo 11");
  await expect(movements).toContainText("Mantención de la caldera");

  // 12 meses: hace dos meses se esperaban $500.000 y el mes pasado $800.000, y se recaudó todo.
  const year = page.getByRole("region", { name: "Últimos 12 meses" });
  await expect(year.locator("figcaption")).toContainText("se recaudó todo lo esperado");
  await expect(year.locator("figcaption")).toContainText(
    `desde ${monthAgo(2)}, la cartera pasó de ${money(500_000)} a ${money(800_000)} al mes.`,
  );
});

test("«Ver el resumen de» un corredor muestra solo su cartera, y un pendiente abre la ficha", { tag: ["@RF13", "@RF12"] }, async ({ page }) => {
  const data = e2eData().scenarios.resumen;
  await openSummary(page);

  await page.getByRole("combobox", { name: "Ver el resumen de" }).selectOption({ label: "Rodrigo Recaudador E2E" });
  await expect(page).toHaveURL(new RegExp(`corredor=${data.agent}`));
  await expect(page.getByText(/Llevas recaudado/)).toContainText(`Llevas recaudado ${money(0)} de los ${money(300_000)}`);
  const portfolio = page.getByRole("region", { name: "Cartera" });
  await expect(leader(portfolio, "Propiedades")).toHaveText("1");
  await expect(leader(portfolio, "Arrendadas")).toHaveText("1");
  await expect(leader(portfolio, "Disponibles")).toHaveText("0");

  // De vuelta a toda la corredora, la propiedad disponible es un pendiente que lleva a su ficha.
  await page.getByRole("combobox", { name: "Ver el resumen de" }).selectOption({ label: "Toda la corredora" });
  const pending = page.getByRole("region", { name: "Pendientes" });
  await expect(pending).toContainText("Pasaje Cartera 33 quedó disponible hoy.");
  if (overdueToday) await expect(pending).toContainText(`Una cuota atrasada suma ${money(300_000)}.`);
  await pending.getByRole("link", { name: "Pasaje Cartera 33" }).click();
  await expect(page).toHaveURL(/\/dashboard\/propiedades\?propiedad=[0-9a-f-]{36}$/);
  await expect(page.getByRole("dialog", { name: "Pasaje Cartera 33" })).toBeVisible();

  // Y una fila por cobrar abre la ficha del contrato.
  await page.goto("/dashboard");
  await page.getByRole("region", { name: "Por cobrar" }).getByRole("button", { name: "Calle Cobro 22" }).click();
  await expect(page).toHaveURL(new RegExp(`arriendo=${data.rentals.pending}`));
  await expect(page.getByRole("dialog", { name: "Calle Cobro 22" })).toContainText("Ramón Pendiente E2E");
});
