// Pruebas de mutación del frontend (anexos/plan-pruebas-automatizadas.md, sección 9, fase P6): Stryker cambia el
// código de la lógica de utils/ (RUT, fechas, montos, cuotas, reglas de contraseña, roles y plan) y corre las pruebas
// de Vitest que lo cubren. Cada archivo debe llegar a 80 % de mutantes muertos (quality/mutation-floors.mjs).
//   npm run mutation          (en el CI, cada semana: .github/workflows/semanal.yml)
// Stryker trabaja en una copia (.stryker-tmp): no toca los archivos del proyecto.
import { fileURLToPath } from "node:url";

// Las pruebas importan las tablas compartidas desde backend/ (alias @backend de vite.config.js). Desde la copia en
// .stryker-tmp la ruta relativa no llega: se fija la carpeta real (la heredan los procesos de Vitest).
process.env.NUA_BACKEND = fileURLToPath(new URL("../backend", import.meta.url));

/** @type {import("@stryker-mutator/api/core").PartialStrykerOptions} */
export default {
  testRunner: "vitest",
  plugins: ["@stryker-mutator/vitest-runner"],
  vitest: { configFile: "vite.config.js" },
  mutate: [
    "src/utils/RUTValidator.ts",
    "src/utils/dates.ts",
    "src/utils/formatters.ts",
    "src/utils/installments.ts",
    "src/utils/passwordRules.ts",
    "src/utils/roles.ts",
    "src/utils/plan.ts",
  ],
  coverageAnalysis: "perTest",
  reporters: ["clear-text", "progress", "html", "json"],
  htmlReporter: { fileName: "reports/mutation/index.html" },
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
  // El piso por archivo lo revisa quality/mutation-floors.mjs; este es el del conjunto.
  thresholds: { high: 90, low: 80, break: 80 },
  tempDirName: ".stryker-tmp",
  // Stryker reescribe el tsconfig de la copia con una función que TypeScript 6 ya no tiene: Vitest no lo necesita,
  // así que se le indica uno que no existe y se salta ese paso.
  tsconfigFile: "tsconfig.no-existe.json",
  concurrency: 4,
};
