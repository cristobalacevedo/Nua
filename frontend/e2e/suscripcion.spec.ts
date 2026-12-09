import { test, expect, type Page } from "@playwright/test";
import { NEEDS_DATA, apiAs, e2eData, hasData } from "./support/data";
import { signIn } from "./support/session";

// La suscripción de la corredora en la interfaz (sección 8.2): suspendida y prueba vencida dejan la cuenta
// en solo lectura en todas las páginas (Mi cuenta y calcular el riesgo siguen); con el pago pendiente se
// trabaja igual y el aviso solo lo ven titular y administradores. Una corredora de e2e_setup por estado.

test.skip(!hasData(), NEEDS_DATA);

const banner = (page: Page, label: string) => page.getByRole("status").filter({ hasText: label });

/** En cada página de la cartera, el botón de crear está deshabilitado y la razón queda a la vista. */
async function expectReadOnlyEverywhere(page: Page, reason: string) {
  const pages: [string, string][] = [
    ["/dashboard/propiedades", "Nueva propiedad"],
    ["/dashboard/personas", "Nuevo propietario"],
    ["/dashboard/arriendos", "Nuevo arriendo"],
    ["/dashboard/gastos", "Registrar gasto"],
  ];
  for (const [path, button] of pages) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: button })).toBeDisabled();
    await expect(page.getByText(reason).first()).toBeVisible();
  }
  // El Resumen no ofrece registrar pagos ni crear arriendos.
  await page.goto("/dashboard");
  await expect(page.getByText(reason).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Registrar pago" })).toHaveCount(0);
}

test("suspendida: aviso, solo lectura en toda la cartera; Mi cuenta y calcular el riesgo siguen", { tag: ["@RF01"] }, async ({ page }) => {
  const scenario = e2eData().scenarios.suspendida;
  const reason = "La cuenta de la corredora está suspendida: solo lectura.";
  await signIn(page, scenario.users.titular);
  await expect(banner(page, "Cuenta suspendida")).toContainText(`${scenario.name} está en solo lectura`);
  await expect(banner(page, "Cuenta suspendida")).toContainText("Escribe a Nua para reactivarla.");
  await expectReadOnlyEverywhere(page, reason);

  // El riesgo se calcula, pero no se guarda en una ficha (DEF-26).
  await page.goto("/dashboard/riesgo");
  await page.getByRole("button", { name: "Evaluar" }).click();
  const result = page.getByRole("region", { name: "Resultado" });
  await expect(result).toContainText("Recomendación");
  await expect(result).toContainText(`${reason} La evaluación se puede calcular, pero no guardar en una ficha.`);
  await expect(result.getByRole("button", { name: "Guardar evaluación" })).toHaveCount(0);

  // Mi cuenta sí se edita.
  await page.goto("/dashboard/configuracion/cuenta");
  await page.getByLabel("Apellidos").fill("Suspendida E2E Editada");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();

  // Y la API, no solo la interfaz, rechaza escribir.
  const api = await apiAs(scenario.users.titular);
  const response = await api.post("/api/landlords/", { data: { name: "No" } });
  expect(response.status()).toBe(403);
  expect((await response.json()).code).toBe("organization_suspended");
});

test("suspendida: el corredor ve el aviso dirigido al titular", { tag: ["@RF01"] }, async ({ page }) => {
  await signIn(page, e2eData().scenarios.suspendida.users.corredor);
  await expect(banner(page, "Cuenta suspendida")).toContainText("El titular puede reactivarla con Nua.");
  await page.goto("/dashboard/propiedades");
  await expect(page.getByRole("button", { name: "Nueva propiedad" })).toBeDisabled();
});

test("prueba vencida: aviso con la fecha y solo lectura", { tag: ["@RF01"] }, async ({ page }) => {
  await signIn(page, e2eData().scenarios.vencida.users.titular);
  const notice = banner(page, "Prueba terminada");
  await expect(notice).toContainText(/La prueba terminó el \d{1,2} de [a-z]+: la cuenta está en solo lectura/);
  await expect(notice).toContainText("Escribe a Nua para activarla.");
  await expectReadOnlyEverywhere(page, "La prueba terminó: la cuenta está en solo lectura hasta que se active.");
});

test("pago pendiente: el titular ve el aviso y todos trabajan con acceso completo", { tag: ["@RF01"] }, async ({ browser, page }) => {
  const scenario = e2eData().scenarios.morosa;
  await signIn(page, scenario.users.titular);
  await expect(banner(page, "Pago pendiente")).toContainText("Mantienes el acceso completo");
  await page.goto("/dashboard/propiedades");
  await expect(page.getByRole("button", { name: "Nueva propiedad" })).toBeEnabled();

  const context = await browser.newContext();
  const broker = await context.newPage();
  await signIn(broker, scenario.users.corredor);
  await broker.goto("/dashboard/propiedades");
  await expect(broker.getByRole("button", { name: "Nueva propiedad" })).toBeEnabled();
  await expect(banner(broker, "Pago pendiente")).toHaveCount(0);
  await context.close();
});
