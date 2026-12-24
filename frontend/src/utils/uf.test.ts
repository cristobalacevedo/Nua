import { describe, it, expect } from "vitest";
import { amountOn, formatUfPrice, isEarlyUfPayment, ufToClp } from "./uf";
import { UF_CASES } from "../test/sharedData";

describe("RF05 pesos de un monto en UF con la tabla compartida con to_clp (testdata/uf.json)", () => {
  it.each(UF_CASES)("$case", ({ uf, value, clp }) => {
    expect(ufToClp(uf, value)).toBe(clp);
  });
});

describe("RF05 monto de una cuota según el día en que se paga", () => {
  const inUf = { due_date: "2026-12-05", amount: 810000, amount_uf: "20.00" };
  const inPesos = { due_date: "2026-12-05", amount: 450000, amount_uf: null };

  it("al vencer o después, el monto es el de la cuota", () => {
    expect(amountOn(inUf, "2026-12-05", 40000)).toBe(810000);
    expect(amountOn(inUf, "2026-12-20", 40000)).toBe(810000);
  });

  it("antes de vencer, una cuota en UF vale la UF de ese día y sin esa UF no hay monto", () => {
    expect(isEarlyUfPayment(inUf, "2026-12-04")).toBe(true);
    expect(amountOn(inUf, "2026-12-04", 39900)).toBe(798000);
    expect(amountOn(inUf, "2026-12-04", null)).toBeNull();
  });

  it("en pesos, la fecha no cambia nada", () => {
    expect(isEarlyUfPayment(inPesos, "2026-12-01")).toBe(false);
    expect(amountOn(inPesos, "2026-12-01", undefined)).toBe(450000);
  });

  it("muestra la UF con centavos", () => {
    expect(formatUfPrice(41622.2)).toBe("$41.622,20");
    expect(formatUfPrice("39000.00")).toBe("$39.000,00");
  });
});
