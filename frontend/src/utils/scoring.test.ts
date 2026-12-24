import { describe, it, expect } from "vitest";
import { scoringInputError } from "./scoring";
import { RIESGO_CASES } from "../test/sharedData";

describe("RF09 DEF-17 coherencia de los datos del postulante con la tabla compartida (testdata/riesgo.json)", () => {
  it.each(RIESGO_CASES.cases)("$case", ({ changes, field }) => {
    expect(scoringInputError({ ...RIESGO_CASES.base, ...changes })?.field ?? null).toBe(field);
  });

  it("primero pide lo que falta", () => {
    expect(scoringInputError({ ...RIESGO_CASES.base, monto_arriendo_clp: 0 })?.message).toBe("Falta el arriendo mensual.");
    expect(scoringInputError({ ...RIESGO_CASES.base, sueldo_liquido_clp: 0 })?.message).toBe("Falta el sueldo líquido.");
  });
});
