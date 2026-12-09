// @ts-check
// Vuelve a grabar las respuestas de la API (e2e-visual/har/) contra el stack de desarrollo, en el equipo (no
// en Docker): necesita docker compose para e2e_setup. Después hay que regenerar las capturas base con
// `npm run visual:update` y revisar el diff de las imágenes antes de subirlas.
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Una grabación completa parte de cero; con un filtro (--grep …) solo se reemplazan las grabadas.
if (process.argv.length <= 2) rmSync(resolve(frontend, "e2e-visual", "har"), { recursive: true, force: true });
mkdirSync(resolve(frontend, "e2e-visual", "har"), { recursive: true });
const result = spawnSync("npx", ["playwright", "test", "-c", "playwright.visual.config.ts", ...process.argv.slice(2)], {
  cwd: frontend,
  stdio: "inherit",
  shell: true,
  env: { ...process.env, E2E_VISUAL_RECORD: "1" },
});
process.exit(result.status ?? 1);
