import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Consola de plataforma (fase 6 del plan): ingreso con MFA, Lectura sin escritura y con el RUT
// enmascarado, accesibilidad (axe WCAG 2.1 A/AA en claro y oscuro) y 375 px sin desborde. Requiere el
// stack de desarrollo con el servicio `consola` (puerto 5175) y `seed_core_data.py`, que crea las
// cuentas de staff de los e2e con el MFA ya enrolado (secretos fijos de desarrollo, repetidos aquí).
// Solo lee datos. Ingresar cuenta para el límite de 5 por minuto de la consola: si se repite en menos
// de un minuto puede responder 429.
declare const process: { env: Record<string, string | undefined> };
const CONSOLE = process.env.E2E_CONSOLE_URL ?? "http://localhost:5175";
const API_URL = process.env.E2E_API_URL ?? "http://localhost:8000";
const PASSWORD = process.env.E2E_STAFF_PASSWORD ?? "admin123";
const OWNER = { email: process.env.E2E_OWNER_EMAIL ?? "consola-e2e@nua.cl", totp: process.env.E2E_OWNER_TOTP ?? "NUAE2EOWNERDEVKEY234567ABCDEFGHI" };
const VIEWER = {
  email: process.env.E2E_VIEWER_EMAIL ?? "lectura-e2e@nua.cl",
  totp: process.env.E2E_VIEWER_TOTP ?? "NUAE2ELECTURADEVKEY234567ABCDEFG",
};

const PAGES = [
  "/",
  "/corredoras",
  "/corredoras?nueva=1",
  "/planes",
  "/auditoria",
  "/staff",
  "/staff?persona=nueva",
  "/cuenta",
];

/** Código TOTP (RFC 6238, SHA-1, 6 dígitos, 30 s) con Web Crypto. */
async function totp(secret: string, offset = 0): Promise<string> {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret.replace(/=+$/, "")) bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  const key = new Uint8Array(Math.floor(bits.length / 8)).map((_, i) => parseInt(bits.slice(i * 8, i * 8 + 8), 2));
  const counter = new Uint8Array(8);
  let step = Math.floor(Date.now() / 30_000) + offset;
  for (let i = 7; i >= 0; i--) {
    counter[i] = step & 0xff;
    step = Math.floor(step / 256);
  }
  const hmacKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, counter));
  const o = mac[mac.length - 1] & 0x0f;
  const value = ((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return String(value % 1_000_000).padStart(6, "0");
}

/** Ingreso por la API (clave + código); un código ya usado se reintenta con el del paso siguiente. */
async function apiLogin(request: APIRequestContext, who: { email: string; totp: string }) {
  const login = await request.post(`${API_URL}/api/backoffice/auth/login/`, { data: { email: who.email, password: PASSWORD } });
  expect(login.ok(), await login.text()).toBe(true);
  const { mfa_token } = await login.json();
  for (const offset of [0, 1]) {
    const mfa = await request.post(`${API_URL}/api/backoffice/auth/mfa/`, { data: { mfa_token, code: await totp(who.totp, offset) } });
    if (mfa.ok()) return (await mfa.json()) as { access: string; refresh: string };
  }
  throw new Error(`No se pudo ingresar a la consola como ${who.email}`);
}

/** Deja la sesión en sessionStorage antes de cargar la página (la consola no usa cookies). */
async function useSession(page: Page, tokens: { access: string; refresh: string }) {
  await page.addInitScript((value) => {
    sessionStorage.setItem("nua-consola-sesion", JSON.stringify({ state: { ...value, lastActivity: Date.now() }, version: 0 }));
  }, tokens);
}

const overflows = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

test.describe.configure({ mode: "serial" });

test("Lectura ingresa con su código, no puede escribir y ve el RUT natural enmascarado", async ({ page }) => {
  await page.goto(`${CONSOLE}/login`);
  await page.getByLabel("Correo", { exact: true }).fill(VIEWER.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Código de verificación" })).toBeVisible();
  for (const offset of [0, 1]) {
    await page.getByLabel("Código", { exact: true }).fill(await totp(VIEWER.totp, offset));
    await page.getByRole("button", { name: "Verificar" }).click();
    if (await page.waitForURL(`${CONSOLE}/`, { timeout: 5_000 }).then(() => true, () => false)) break;
  }
  await expect(page).toHaveURL(`${CONSOLE}/`);
  await expect(page.getByRole("link", { name: "Nueva corredora" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Staff" })).toHaveCount(0);

  await page.goto(`${CONSOLE}/corredoras?tipo=natural`);
  const row = page.getByRole("button", { name: "Marcela Tapia Propiedades" });
  await expect(row).toBeVisible();
  await expect(page.getByText(/^\d{1,2}\.•••\.•••-[\dkK]$/).first()).toBeVisible();
  await row.click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Tu rol es de solo lectura.")).toBeVisible();
  await expect(sheet.getByText("Más acciones")).toHaveCount(0);
});

test.describe("Owner", () => {
  let tokens: { access: string; refresh: string };
  test.beforeAll(async ({ request }) => {
    tokens = await apiLogin(request, OWNER);
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`axe sin fallas WCAG 2.1 A/AA en ${scheme === "light" ? "claro" : "oscuro"}`, async ({ page }) => {
      // Recorre todas las páginas con axe y la red quieta en cada una: en paralelo con los demás specs
      // pasaba los 30 s por defecto.
      test.slow();
      await page.emulateMedia({ colorScheme: scheme });
      await useSession(page, tokens);
      for (const path of PAGES) {
        await page.goto(`${CONSOLE}${path}`);
        await expect(page.getByRole("main")).toBeVisible();
        await page.waitForLoadState("networkidle");
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(results.violations.map((v) => `${path}: ${v.id} (${v.nodes.length})`)).toEqual([]);
      }
    });
  }

  test("a 375 px no hay desborde y la ficha ocupa la pantalla", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await useSession(page, tokens);
    for (const path of [...PAGES, "/corredoras?estado=todas"]) {
      await page.goto(`${CONSOLE}${path}`);
      await expect(page.getByRole("main")).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(await overflows(page), path).toBe(false);
    }
    await page.goto(`${CONSOLE}/corredoras`);
    await page.getByRole("button", { name: "Corredora demo" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("heading", { name: /^Uso y límites/ })).toBeVisible();
    expect((await sheet.boundingBox())?.width).toBeGreaterThanOrEqual(370);
    expect(await overflows(page)).toBe(false);
  });
});
