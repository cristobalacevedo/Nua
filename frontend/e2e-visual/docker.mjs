// @ts-check
// Corre la regresión visual dentro de la imagen oficial de Playwright de la misma versión que la instalada:
// las capturas base se generan y comparan en Linux, nunca en Windows. Los argumentos pasan a Playwright.
//   node e2e-visual/docker.mjs                       comparar
//   node e2e-visual/docker.mjs --update-snapshots    aceptar las diferencias
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(resolve(frontend, "node_modules/@playwright/test/package.json"), "utf8"));
const args = [
  "run", "--rm", "--ipc=host", "-v", `${frontend}:/work`, "-w", "/work",
  ...(process.env.CI ? ["-e", "CI=1"] : []),
  `mcr.microsoft.com/playwright:v${version}-noble`,
  "node", "node_modules/@playwright/test/cli.js", "test", "-c", "playwright.visual.config.ts", ...process.argv.slice(2),
];
const result = spawnSync("docker", args, { stdio: "inherit" });
process.exit(result.status ?? 1);
