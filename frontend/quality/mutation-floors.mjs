// @ts-check
// Piso de mutación por archivo (anexos/plan-pruebas-automatizadas.md, sección 9): lee el informe JSON de Stryker
// (reports/mutation/mutation.json) y exige que cada archivo mutado tenga al menos FLOOR % de mutantes muertos.
// Puntaje como el de Stryker: (muertos + timeout) / (muertos + timeout + sobrevivientes + sin cobertura).
//   node quality/mutation-floors.mjs [reports/mutation/mutation.json]
import { readFileSync } from "node:fs";

const FLOOR = 80;
const DETECTED = new Set(["Killed", "Timeout"]);
const UNDETECTED = new Set(["Survived", "NoCoverage"]);

/** @param {{ files: Record<string, { mutants: { status: string }[] }> }} report */
export function scores(report) {
  return Object.entries(report.files).map(([file, { mutants }]) => {
    const detected = mutants.filter((m) => DETECTED.has(m.status)).length;
    const undetected = mutants.filter((m) => UNDETECTED.has(m.status)).length;
    const total = detected + undetected;
    return { file, detected, undetected, score: total ? (100 * detected) / total : 100 };
  });
}

const path = process.argv[2] ?? "reports/mutation/mutation.json";
const rows = scores(JSON.parse(readFileSync(path, "utf8")));
for (const r of rows) console.log(`${r.file.padEnd(32)} ${r.score.toFixed(1).padStart(5)} %  (${r.detected} muertos, ${r.undetected} sobreviven)`);
const low = rows.filter((r) => r.score < FLOOR);
if (low.length) {
  console.log(`\nBajo el piso de ${FLOOR} %:\n- ${low.map((r) => `${r.file}: ${r.score.toFixed(1)} %`).join("\n- ")}`);
  process.exit(1);
}
console.log(`\nTodos los archivos tienen al menos ${FLOOR} % de mutantes muertos.`);
