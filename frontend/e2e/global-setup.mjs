// @ts-check
// Datos propios de cada corrida (anexos/plan-pruebas-automatizadas.md, sección 8.1).
//
// Corre `manage.py e2e_setup --json` en el stack de Docker Compose: borra la corredora de la corrida
// anterior y crea "Corredora E2E" con una cuenta por rol y una cartera determinista, más "Corredora E2E B"
// para el aislamiento. Después deja las credenciales en variables de entorno (las leen los specs, que
// siguen aceptando E2E_EMAIL y E2E_PASSWORD) y guarda una sesión por rol en e2e/.auth/<rol>.json.
//
// Va en JavaScript porque el tsconfig del frontend incluye e2e/ sin los tipos de Node.
//   E2E_SETUP=off       no crea nada: para otro entorno, con E2E_EMAIL y E2E_PASSWORD (como antes).
//   E2E_SETUP_CMD=...   otro comando que imprima el mismo JSON (por defecto, docker compose exec).
//   E2E_SETUP=reuse     usa los datos y las sesiones de la corrida anterior (e2e/.auth/): para repetir un spec
//                       mientras se escribe. Lo que la corrida anterior gastó (el enlace de activación, una clave
//                       cambiada, la titularidad transferida) ya no está.
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..", "..");
const authDir = resolve(here, ".auth");
const ROLES = ["titular", "administrador", "supervisor", "corredor", "invitado"];
const DEFAULT_COMMAND = "docker compose exec -T backend python manage.py e2e_setup --json";

/** @param {string} command */
function runSetup(command) {
  let output;
  try {
    output = execSync(command, { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    const err = /** @type {{ stderr?: string, message: string }} */ (error);
    throw new Error(
      `No se pudo preparar la corredora de los e2e con «${command}».\n` +
        "¿Está levantado el stack (docker compose up) y corriste seed_core_data.py?\n" +
        (err.stderr || err.message),
    );
  }
  const line = output.trim().split(/\r?\n/).reverse().find((l) => l.startsWith("{"));
  if (!line) throw new Error(`e2e_setup no devolvió JSON:\n${output}`);
  return JSON.parse(line);
}

/** @param {import("@playwright/test").FullConfig} config */
export default async function globalSetup(config) {
  if (process.env.E2E_SETUP === "off") return;

  const saved = resolve(authDir, "datos.json");
  const reuse = process.env.E2E_SETUP === "reuse" && existsSync(saved);
  const data = reuse ? JSON.parse(readFileSync(saved, "utf8")) : runSetup(process.env.E2E_SETUP_CMD ?? DEFAULT_COMMAND);
  mkdirSync(authDir, { recursive: true });
  writeFileSync(saved, JSON.stringify(data, null, 2));

  // Los workers heredan el entorno del proceso principal.
  process.env.E2E_EMAIL = data.users.titular;
  process.env.E2E_PASSWORD = data.password;
  process.env.E2E_OTHER_EMAIL = data.other.email;
  for (const role of ROLES) process.env[`E2E_${role.toUpperCase()}_EMAIL`] = data.users[role];
  process.env.E2E_AUTH_DIR = authDir;
  // Todo lo demás (corredoras de cada situación, ids de la cartera, enlace de activación): e2e/support/data.ts.
  process.env.E2E_DATA = JSON.stringify(data);
  if (reuse) return;

  // Una sesión guardada por rol: los specs que la usan no pasan por el formulario de ingreso.
  // Con «Recordar» la sesión va a localStorage, que es lo que guarda storageState.
  const baseURL = config.projects[0]?.use?.baseURL ?? "http://localhost:5173";
  const browser = await chromium.launch();
  try {
    for (const role of ROLES) {
      const context = await browser.newContext({ baseURL });
      const page = await context.newPage();
      await page.goto("/login");
      await page.getByLabel("Correo", { exact: true }).fill(data.users[role]);
      await page.getByLabel("Contraseña", { exact: true }).fill(data.password);
      await page.getByLabel("Recordar mi correo en este equipo").check();
      await page.getByRole("button", { name: "Ingresar" }).click();
      await page.waitForURL(/\/dashboard$/);
      await context.storageState({ path: resolve(authDir, `${role}.json`) });
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
