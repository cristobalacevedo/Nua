import { expect, request, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { password, signIn } from "./session";

// Lo que dejó `manage.py e2e_setup --json` (e2e/global-setup.mjs lo pasa a los workers en E2E_DATA): las
// corredoras de cada situación, los ids de la cartera determinista y el enlace de activación.
// (El tsconfig del frontend no incluye los tipos de Node; Playwright corre en Node y sí tiene `process`.)
declare const process: { env: Record<string, string | undefined> };

export interface Scenario {
  id: string;
  name: string;
  users: Record<string, string>;
  [extra: string]: unknown;
}

export interface E2EData {
  password: string;
  organization: { id: string; name: string };
  users: Record<"titular" | "administrador" | "supervisor" | "corredor" | "invitado", string>;
  accounts: Record<"clave" | "correo" | "pendiente", string>;
  activation: string;
  staff: string;
  other: { email: string; organization: { id: string; name: string }; property: string };
  portfolio: {
    landlords: Record<"lorena" | "pedro", string>;
    tenants: Record<"tomas" | "valentina", string>;
    properties: Record<"rented" | "assigned" | "available", string>;
    rental: string;
    expense: string;
  };
  scenarios: {
    resumen: Scenario & { rentals: { paid: string; pending: string }; agent: string };
    suspendida: Scenario;
    vencida: Scenario;
    morosa: Scenario;
    cancelada: Scenario;
    independiente: Scenario;
    asignada: Scenario & { properties: Record<"a" | "b", string>; landlords: Record<"a" | "b", string> };
    traspaso: Scenario;
  };
}

/**
 * Los datos de la corrida. Sin e2e_setup (E2E_SETUP=off, otro entorno) no existen: la prueba que los
 * necesita se salta con `test.skip(!hasData(), …)`.
 */
export function e2eData(): E2EData {
  const raw = process.env.E2E_DATA;
  if (!raw) throw new Error("Sin datos de e2e_setup (E2E_DATA): esta prueba necesita las corredoras de la corrida.");
  return JSON.parse(raw) as E2EData;
}

export const hasData = (): boolean => Boolean(process.env.E2E_DATA);
export const NEEDS_DATA = "Necesita las corredoras de manage.py e2e_setup (no corre con E2E_SETUP=off).";

export const API_URL = (): string => process.env.E2E_API_URL ?? "http://localhost:8000";

/** Un cliente de la API con el token de la cuenta. */
export async function apiAs(email: string, pass = password()): Promise<APIRequestContext> {
  const anonymous = await request.newContext({ baseURL: API_URL() });
  const login = await anonymous.post("/api/auth/login/", { data: { email, password: pass } });
  expect(login.ok(), `ingreso de ${email}: ${await login.text()}`).toBeTruthy();
  const { access } = await login.json();
  await anonymous.dispose();
  return request.newContext({ baseURL: API_URL(), extraHTTPHeaders: { Authorization: `Bearer ${access}` } });
}

/** Una página nueva, en su propio contexto, con la sesión de la cuenta (ingresa con el formulario). */
export async function pageAs(browser: Browser, email: string, pass = password()): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, email, pass);
  return page;
}

/** RUT válido (módulo 11) con puntos y guion, a partir de su cuerpo. */
export function rut(body: number): string {
  let sum = 0;
  let factor = 2;
  for (const digit of String(body).split("").reverse()) {
    sum += Number(digit) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const rest = 11 - (sum % 11);
  const dv = rest === 11 ? "0" : rest === 10 ? "K" : String(rest);
  return `${String(body).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${dv}`;
}

/** Un sufijo único para lo que crea una prueba (dos workers pueden partir en el mismo milisegundo). */
export const uniqueStamp = (): string =>
  `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 100)
    .toString()
    .padStart(2, "0")}`;

/** $1.234.567, como formatMoney de la app. */
export const money = (amount: number): string => `$${amount.toLocaleString("es-CL").replace(/,/g, ".")}`;

/** "Hoy" en Chile (la zona de las cuentas de e2e_setup) como AAAA-MM-DD. */
export function todayInChile(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
}
