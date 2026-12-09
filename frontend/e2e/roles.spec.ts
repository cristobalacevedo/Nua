import { test, expect, type Page } from "@playwright/test";
import { NEEDS_DATA, e2eData, hasData, pageAs } from "./support/data";
import { sessionOf, signIn, type Role } from "./support/session";

// Roles y visibilidad en la interfaz (sección 8.2): el modo "solo las propias" con dos corredores a la vez,
// lo que cada rol puede hacer en cada página y la persona natural (sin equipo ni corredor a cargo, con un plan
// sin Riesgo y el cupo de propiedades lleno).

test.skip(!hasData(), NEEDS_DATA);

const NOT_FOUND = /No encontramos .+: puede que se haya eliminado o que no esté a tu cargo\./;

test("modo «solo las propias»: cada corredor ve su cartera y no la del otro, ni por la lista ni por la URL", { tag: ["@RF01", "@RF02"] }, async ({ browser }) => {
  // Tres ingresos (con el hash de contraseñas de Django) y una docena de páginas: más que los 30 s por defecto.
  test.setTimeout(90_000);
  const scenario = e2eData().scenarios.asignada;
  const [ana, bruno] = await Promise.all([pageAs(browser, scenario.users.a), pageAs(browser, scenario.users.b)]);

  for (const [page, own, other] of [
    [ana, "A", "B"],
    [bruno, "B", "A"],
  ] as const) {
    await page.goto("/dashboard/propiedades");
    await expect(page.getByRole("row", { name: new RegExp(`Calle Corredor ${own} 5`) })).toBeVisible();
    await expect(page.getByRole("row", { name: new RegExp(`Calle Corredor ${other} 5`) })).toHaveCount(0);
    await page.goto("/dashboard/personas?tipo=propietarios");
    // El directorio muestra "apellidos, nombre".
    await expect(page.getByRole("row", { name: new RegExp(`Asignado E2E, Dueño ${own}`) })).toBeVisible();
    await expect(page.getByRole("row", { name: new RegExp(`Asignado E2E, Dueño ${other}`) })).toHaveCount(0);
  }

  // Por la URL directa, la ficha del otro corredor dice que no está a su cargo.
  await ana.goto(`/dashboard/propiedades?propiedad=${scenario.properties.b}`);
  await expect(ana.getByRole("dialog")).toContainText(NOT_FOUND);
  await ana.goto(`/dashboard/personas?persona=${scenario.landlords.b}`);
  await expect(ana.getByRole("dialog")).toContainText(NOT_FOUND);
  // La titular ve las dos.
  const titular = await pageAs(browser, scenario.users.titular);
  await titular.goto("/dashboard/propiedades");
  await expect(titular.getByRole("row", { name: /Calle Corredor [AB] 5/ })).toHaveCount(2);
  for (const page of [ana, bruno, titular]) await page.context().close();
});

// Lo que cada rol puede hacer: crear en la cartera, guardar una evaluación y las secciones de Configuración.
const CAN_WRITE: Record<Role, boolean> = { titular: true, administrador: true, supervisor: true, corredor: true, invitado: false };
const SETTINGS: Record<Role, { equipo: boolean; plan: boolean }> = {
  titular: { equipo: true, plan: true },
  administrador: { equipo: true, plan: true },
  supervisor: { equipo: false, plan: false },
  corredor: { equipo: false, plan: false },
  invitado: { equipo: false, plan: false },
};
const GUEST_REASON = "Tu rol es Invitado: solo puedes consultar.";

async function expectButton(page: Page, path: string, name: string, enabled: boolean) {
  await page.goto(path);
  const button = page.getByRole("button", { name, exact: true });
  if (enabled) await expect(button).toBeEnabled();
  else {
    await expect(button).toBeDisabled();
    await expect(page.getByText(GUEST_REASON).first()).toBeVisible();
  }
}

for (const role of Object.keys(CAN_WRITE) as Role[]) {
  test.describe(`como ${role}`, () => {
    test.use({ storageState: sessionOf(role) });

    test(`los botones de cada página y las secciones de Configuración corresponden al rol (${role})`, { tag: ["@RF01", "@RF02"] }, async ({ page }) => {
      const write = CAN_WRITE[role];
      await expectButton(page, "/dashboard/propiedades", "Nueva propiedad", write);
      await expectButton(page, "/dashboard/personas", "Nuevo propietario", write);
      await expect(page.getByRole("button", { name: "Nuevo arrendatario" })).toBeEnabled({ enabled: write });
      await expectButton(page, "/dashboard/arriendos", "Nuevo arriendo", write);
      await expectButton(page, "/dashboard/gastos", "Registrar gasto", write);

      await page.goto("/dashboard/riesgo");
      await page.getByRole("button", { name: "Evaluar" }).click();
      const result = page.getByRole("region", { name: "Resultado" });
      await expect(result).toContainText("Recomendación");
      await expect(result.getByRole("button", { name: "Guardar evaluación" })).toHaveCount(write ? 1 : 0);

      await page.goto("/dashboard/configuracion/cuenta");
      const nav = page.getByRole("navigation", { name: "Secciones de configuración" });
      await expect(nav.getByRole("link", { name: "Mi cuenta" })).toBeVisible();
      await expect(nav.getByRole("link", { name: "Equipo" })).toHaveCount(SETTINGS[role].equipo ? 1 : 0);
      await expect(nav.getByRole("link", { name: "Plan y uso" })).toHaveCount(SETTINGS[role].plan ? 1 : 0);
      // Una sección que el rol no ve lleva a Mi cuenta.
      if (!SETTINGS[role].equipo) {
        await page.goto("/dashboard/configuracion/equipo");
        await expect(page).toHaveURL(/\/configuracion\/cuenta$/);
      }
    });
  });
}

test("persona natural: sin Equipo ni corredor a cargo, sin Riesgo en su plan y con el cupo lleno", { tag: ["@RF01", "@RF02"] }, async ({ page }) => {
  await signIn(page, e2eData().scenarios.independiente.users.titular);
  const nav = page.getByRole("navigation", { name: "Principal" });
  await expect(nav.getByRole("link", { name: "Propiedades" })).toBeVisible();
  // El plan Independiente no incluye Riesgo: no está en la cabecera y la página lo explica.
  await expect(nav.getByRole("link", { name: "Riesgo" })).toHaveCount(0);

  await page.goto("/dashboard/propiedades");
  await expect(page.getByRole("columnheader", { name: "Corredor a cargo" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Corredor a cargo" })).toHaveCount(0);
  // Con el cupo lleno (una propiedad), «Nueva propiedad» explica el límite en vez de abrir el formulario.
  await page.getByRole("button", { name: "Nueva propiedad" }).click();
  const limit = page.getByRole("dialog", { name: "Llegaste al límite de tu plan" });
  await expect(limit).toContainText("Tu plan Independiente E2E permite 1 propiedades y ya administras 1.");
  await limit.getByRole("button", { name: "Entendido" }).click();
  await expect(page.getByRole("dialog", { name: "Nueva propiedad" })).toHaveCount(0);

  await page.goto("/dashboard/configuracion/corredora");
  const settings = page.getByRole("navigation", { name: "Secciones de configuración" });
  await expect(settings.getByRole("link", { name: "Equipo" })).toHaveCount(0);
  await expect(page.getByText(/Modo de acceso|solo las propias/i)).toHaveCount(0);
});
