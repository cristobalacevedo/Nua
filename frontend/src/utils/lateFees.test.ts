import { describe, it, expect } from "vitest";
import { chargedDays, clauseText, lateFee, rentalClause } from "./lateFees";
import { MULTA_CASES } from "../test/sharedData";
import { makeRental } from "../test/fixtures";

describe("RF08 multa por atraso con la tabla compartida con late_fee (testdata/multas.json)", () => {
  it.each(MULTA_CASES)("$case", ({ type, value, grace, due, paid, amount, fee }) => {
    expect(lateFee(type ? { type, value, grace_days: grace } : null, due, paid, amount)).toBe(fee);
  });
});

describe("RF08 la cláusula del contrato", () => {
  it("en palabras", () => {
    expect(clauseText({ type: "daily", value: "0.50", grace_days: 5 })).toBe("0,5 % del arriendo por día de atraso, con 5 días de gracia");
    expect(clauseText({ type: "daily", value: "1.00", grace_days: 1 })).toBe("1 % del arriendo por día de atraso, con 1 día de gracia");
    expect(clauseText({ type: "fixed", value: "20000.00", grace_days: 0 })).toBe("$20.000 por cuota atrasada");
  });

  it("se lee del contrato; sin multa pactada no hay cláusula", () => {
    expect(rentalClause(makeRental())).toBeNull();
    expect(rentalClause(makeRental({ late_fee_type: "fixed", late_fee_value: "20000.00", late_fee_grace_days: 3 }))).toEqual({
      type: "fixed",
      value: "20000.00",
      grace_days: 3,
    });
  });

  it("los días de gracia no se cobran", () => {
    const clause = { type: "daily", value: "1", grace_days: 5 } as const;
    expect([4, 5, 6, 10].map((day) => chargedDays(clause, "2026-11-01", `2026-11-${String(day + 1).padStart(2, "0")}`))).toEqual([0, 0, 1, 5]);
  });
});
