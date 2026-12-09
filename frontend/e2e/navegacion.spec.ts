import { test, expect } from "@playwright/test";
import { NEEDS_DATA, e2eData, hasData } from "./support/data";
import { sessionOf } from "./support/session";

// Navegación (sección 8.2): la tabla completa de rutas antiguas, "atrás" cierra la ficha, la página 404 y
// las fichas que no existen o son de otra corredora (DEF-24: no invitan a reintentar).

test.skip(!hasData(), NEEDS_DATA);
test.use({ storageState: sessionOf("titular") });

const REDIRECTS: [string, string][] = [
  ["/", "/dashboard"],
  ["/dashboard/v1", "/dashboard"],
  ["/dashboard/scoring-ia", "/dashboard/riesgo"],
  ["/dashboard/arriendos/nuevo", "/dashboard/arriendos?nuevo=1"],
  ["/dashboard/propiedades/lista", "/dashboard/propiedades"],
  ["/dashboard/propiedades/nuevo", "/dashboard/propiedades?nueva=1"],
  ["/dashboard/personas/propietarios", "/dashboard/personas?tipo=propietarios"],
  ["/dashboard/personas/arrendatarios", "/dashboard/personas?tipo=arrendatarios"],
  ["/dashboard/personas/propietarios/nuevo", "/dashboard/personas?tipo=propietarios&nuevo=propietario"],
  ["/dashboard/personas/arrendatarios/nuevo", "/dashboard/personas?tipo=arrendatarios&nuevo=arrendatario"],
  ["/dashboard/configuracion", "/dashboard/configuracion/cuenta"],
  ["/dashboard/configuracion/empresa", "/dashboard/configuracion/corredora"],
];

test("las rutas antiguas llevan a las nuevas", { tag: ["@RF02"] }, async ({ page, baseURL }) => {
  // Doce páginas, cada una con la app cargando sus datos: con todos los workers a la vez pasa de los 30 s.
  test.setTimeout(90_000);
  for (const [from, to] of REDIRECTS) {
    await page.goto(from);
    await expect(page, `${from} → ${to}`).toHaveURL(`${baseURL}${to}`);
  }
  // Las que abren un panel lo abren.
  await page.goto("/dashboard/personas/arrendatarios/nuevo");
  await expect(page.getByRole("dialog", { name: "Nuevo arrendatario" })).toBeVisible();
});

test("«atrás» cierra la ficha y deja la lista donde estaba", { tag: ["@RF02"] }, async ({ page }) => {
  await page.goto("/dashboard/arriendos");
  await page.getByRole("searchbox", { name: "Buscar contratos" }).fill("Av. Libro");
  await expect(page).toHaveURL(/q=/);
  await page.getByRole("row", { name: /Av\. Libro 101/ }).getByRole("button").first().click();
  await expect(page.getByRole("dialog", { name: "Av. Libro 101" })).toBeVisible();
  await expect(page).toHaveURL(/arriendo=/);
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).not.toHaveURL(/arriendo=/);
  await expect(page.getByRole("searchbox", { name: "Buscar contratos" })).toHaveValue("Av. Libro");
});

test("una dirección que no existe muestra «Página no encontrada»", { tag: ["@RF02"] }, async ({ page }) => {
  await page.goto("/dashboard/no-existe");
  await expect(page.getByRole("heading", { name: "Página no encontrada" })).toBeVisible();
  await page.goto("/no-existe");
  await expect(page.getByRole("heading", { name: "Página no encontrada" })).toBeVisible();
});

test("DEF-24 una ficha inexistente o de otra corredora dice que no está a tu cargo y no invita a reintentar", { tag: ["@regresion", "@DEF-24", "@RF02"] }, async ({ page }) => {
  const missing = "00000000-0000-4000-8000-000000000000";
  const cases = [
    `/dashboard/propiedades?propiedad=${missing}`,
    `/dashboard/propiedades?propiedad=${e2eData().other.property}`, // de la Corredora E2E B
    `/dashboard/personas?persona=${missing}`,
    `/dashboard/arriendos?arriendo=${missing}`,
    `/dashboard/gastos?gasto=${missing}`,
  ];
  for (const path of cases) {
    await page.goto(path);
    const sheet = page.getByRole("dialog");
    await expect(sheet, path).toContainText(/No encontramos .+: puede que se haya eliminado o que no esté a tu cargo\./);
    await expect(sheet, path).not.toContainText(/intenta de nuevo/i);
  }
  // Las cuotas de un contrato que no existe.
  await page.goto(`/dashboard/arriendos/${missing}/pagos`);
  await expect(page.getByText("No se encontró el contrato")).toBeVisible();
});
