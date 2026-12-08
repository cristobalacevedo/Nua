import { expect, type Page } from "@playwright/test";

// Sesiones y cuentas que deja e2e/global-setup.mjs (una por rol de la "Corredora E2E").
// (El tsconfig del frontend no incluye los tipos de Node; Playwright corre en Node y sí tiene `process`.)
declare const process: { env: Record<string, string | undefined> };

export type Role = "titular" | "administrador" | "supervisor" | "corredor" | "invitado";

/** Correo de la cuenta del rol. Sin e2e_setup (E2E_SETUP=off) solo existe el titular: E2E_EMAIL. */
export function emailOf(role: Role = "titular"): string {
  const email = process.env[`E2E_${role.toUpperCase()}_EMAIL`] ?? (role === "titular" ? process.env.E2E_EMAIL : undefined);
  return email ?? "admin@nua.cl";
}

export const password = (): string => process.env.E2E_PASSWORD ?? "admin123";

/**
 * Archivo de la sesión guardada del rol, para `test.use({ storageState: sessionOf("corredor") })`.
 * Sin e2e_setup no hay sesiones guardadas: devuelve undefined y `openDashboard` ingresa con el formulario.
 */
export function sessionOf(role: Role = "titular"): string | undefined {
  const dir = process.env.E2E_AUTH_DIR;
  return dir ? `${dir}/${role}.json` : undefined;
}

/** Ingresa con el formulario y espera el Resumen. */
export async function signIn(page: Page, email = emailOf(), pass = password()): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Correo", { exact: true }).fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(pass);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

/**
 * Abre el Resumen con la sesión guardada; si no hay sesión (otro entorno, E2E_SETUP=off), ingresa con
 * el formulario como el rol indicado.
 */
export async function openDashboard(page: Page, role: Role = "titular"): Promise<void> {
  await page.goto("/dashboard");
  const login = page.getByRole("heading", { name: "Ingresar" });
  const nav = page.getByRole("navigation", { name: "Principal" });
  await expect(login.or(nav).first()).toBeVisible();
  if (await login.isVisible()) await signIn(page, emailOf(role));
}
