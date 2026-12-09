import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Accesibilidad del Libro (fase 8): axe sin fallas WCAG 2.1 A/AA en todas las páginas y en los
// paneles, en claro y oscuro; "Saltar al contenido", foco atrapado en el panel y Escape; y
// movimiento reducido. Solo lee datos.
declare const process: { env: Record<string, string | undefined> };
const EMAIL = process.env.E2E_EMAIL ?? "admin@nua.cl";
const PASSWORD = process.env.E2E_PASSWORD ?? "admin123";

const PAGES = [
  "/dashboard",
  "/dashboard/arriendos",
  "/dashboard/arriendos?nuevo=1",
  "/dashboard/pagos",
  "/dashboard/propiedades",
  "/dashboard/propiedades?nueva=1",
  "/dashboard/personas",
  "/dashboard/personas?nuevo=propietario",
  "/dashboard/gastos",
  "/dashboard/gastos?nuevo=1",
  "/dashboard/riesgo",
  "/dashboard/configuracion/cuenta",
  "/dashboard/configuracion/seguridad",
  "/dashboard/configuracion/preferencias",
  "/dashboard/configuracion/corredora",
  "/dashboard/configuracion/equipo",
  "/dashboard/configuracion/equipo?usuario=nuevo",
  "/dashboard/configuracion/catalogos",
  "/dashboard/no-existe",
];

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Correo", { exact: true }).fill(EMAIL);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function violations(page: Page, label: string) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return result.violations.flatMap((v) => v.nodes.map((n) => `${label}: ${v.id} en ${n.target.join(" ")}`));
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`axe en modo ${colorScheme === "light" ? "claro" : "oscuro"}`, () => {
    // Sin animaciones: axe mide el contraste con los paneles ya abiertos.
    test.use({ colorScheme, contextOptions: { reducedMotion: "reduce" } });

    test("ninguna página ni panel tiene fallas WCAG 2.1 A/AA", { tag: ["@RNF07"] }, async ({ page }) => {
      test.setTimeout(120_000);
      await page.goto("/login");
      const found = await violations(page, "/login");
      // Página pública de activación, con un enlace que ya no sirve.
      await page.goto("/activar#MQ.c0-invalido");
      await expect(page.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
      found.push(...(await violations(page, "/activar")));
      await signIn(page);
      for (const url of PAGES) {
        await page.goto(url);
        await page.waitForLoadState("networkidle");
        found.push(...(await violations(page, url)));
      }
      expect(found).toEqual([]);
    });

    // Los errores de validación a la vista (texto en ladrillo, aria-invalid, mensajes de ayuda) también pasan.
    test("los paneles y formularios con errores de validación no tienen fallas WCAG 2.1 A/AA", { tag: ["@RNF07"] }, async ({ page }) => {
      test.setTimeout(120_000);
      await page.goto("/login");
      await page.getByRole("button", { name: "Ingresar" }).click();
      await expect(page.getByText("Escribe tu correo.")).toBeVisible();
      const found = await violations(page, "/login con errores");
      await signIn(page);
      const forms: [string, string, string][] = [
        ["/dashboard/personas?nuevo=propietario", "Crear", "Nuevo propietario"],
        ["/dashboard/propiedades?nueva=1", "Siguiente", "Nueva propiedad"],
        ["/dashboard/arriendos?nuevo=1", "Crear contrato", "Nuevo contrato"],
        ["/dashboard/gastos?nuevo=1", "Guardar gasto", "Registrar gasto"],
        ["/dashboard/configuracion/equipo?usuario=nuevo", "Agregar", "Agregar usuario"],
      ];
      for (const [url, submit, panel] of forms) {
        await page.goto(url);
        const dialog = page.getByRole("dialog", { name: panel });
        await dialog.getByRole("button", { name: submit, exact: true }).click();
        await expect(dialog.locator('[aria-invalid="true"]').first()).toBeVisible();
        found.push(...(await violations(page, `${url} con errores`)));
      }
      await page.goto("/dashboard/configuracion/seguridad");
      await page.getByRole("button", { name: "Cambiar contraseña" }).click();
      await expect(page.locator('[aria-invalid="true"]').first()).toBeVisible();
      found.push(...(await violations(page, "seguridad con errores")));
      expect(found).toEqual([]);
    });
  });
}

test("con teclado: saltar al contenido, el panel atrapa el foco y Escape lo cierra", { tag: ["@RNF07"] }, async ({ page }) => {
  await signIn(page);
  await page.goto("/dashboard/gastos");
  await page.waitForLoadState("networkidle");

  // La primera parada es "Saltar al contenido" y lleva al contenido, no a la cabecera.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Saltar al contenido" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("#contenido"))).toBe(true);

  // El panel se abre con el teclado, atrapa el foco y al cerrarlo lo devuelve al botón.
  const opener = page.getByRole("button", { name: "Registrar gasto" });
  await opener.focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog", { name: "Registrar gasto" });
  await expect(panel).toBeVisible();
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test.describe("movimiento reducido", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("el panel lateral aparece sin animación", { tag: ["@RNF07"] }, async ({ page }) => {
    await signIn(page);
    await page.goto("/dashboard/gastos?nuevo=1");
    await expect(page.getByRole("dialog")).toBeVisible();
    // Elementos del panel (y su fondo) que siguen animándose más de 1 ms.
    const animated = await page.evaluate(() =>
      [...document.querySelectorAll('[role="dialog"], [role="dialog"] *, .animate-fade-in')]
        .map((el) => ({ el, style: getComputedStyle(el) }))
        .filter(
          ({ style }) =>
            style.animationName !== "none" &&
            parseFloat(style.animationDuration) * (style.animationDuration.endsWith("ms") ? 0.001 : 1) > 0.001,
        )
        .map(({ el, style }) => `${el.tagName} ${style.animationName} ${style.animationDuration}`),
    );
    expect(animated).toEqual([]);
  });
});
