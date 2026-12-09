// @ts-check
// Antes de grabar (npm run visual:record): la corredora de los e2e con su cartera y una sesión por rol
// (e2e/global-setup.mjs), el día de la grabación (data/meta.json) y la sesión del titular sin firma
// (data/session.json), que es la que usan las capturas. Sin firma el token no sirve contra ningún backend.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import e2eSetup from "../e2e/global-setup.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const unsign = (/** @type {string} */ text) =>
  text.replace(/(eyJ[\w-]+\.eyJ[\w-]+\.)[\w-]+/g, "$1firma-de-prueba");

/** @param {import("@playwright/test").FullConfig} config */
export default async function recordSetup(config) {
  await e2eSetup(config);
  mkdirSync(resolve(here, "data"), { recursive: true });
  writeFileSync(resolve(here, "data", "meta.json"), JSON.stringify({ recordedAt: new Date().toISOString() }, null, 2) + "\n");
  const session = readFileSync(resolve(here, "..", "e2e", ".auth", "titular.json"), "utf8");
  writeFileSync(resolve(here, "data", "session.json"), unsign(session));
}
