import { describe, it, expect } from "vitest";
import { passwordReady, passwordRules, resemblesOwner } from "./passwordRules";
import { CLAVE_CASES } from "../test/sharedData";

const { owner, cases } = CLAVE_CASES;

describe("RF01 reglas de contraseña con la tabla compartida con Django (testdata/claves.json)", () => {
  it.each(cases)("$case", ({ password, length, numeric, similar }) => {
    const [lengthRule, numericRule, similarRule, commonRule, repeatRule] = passwordRules(password, password, owner);
    expect(lengthRule.ok).toBe(length);
    expect(numericRule.ok).toBe(numeric);
    expect(similarRule.ok).toBe(!similar);
    expect(resemblesOwner(password, owner)).toBe(similar);
    // La contraseña común solo la revisa el servidor; repetirla igual siempre coincide.
    expect(commonRule.ok).toBeNull();
    expect(repeatRule.ok).toBe(true);
    expect(passwordReady(password, password, owner)).toBe(length && numeric && !similar);
  });
});

describe("RF01 reglas en vivo", () => {
  it("sin nada escrito no marca nada como fallido", () => {
    expect(passwordRules("", "", owner).map((r) => r.ok)).toEqual([null, null, null, null, null]);
    expect(passwordReady("", "", owner)).toBe(false);
  });

  it("la repetición se revisa recién cuando se escribe", () => {
    expect(passwordRules("Ciruela!Verde27", "", owner)[4].ok).toBeNull();
    expect(passwordRules("Ciruela!Verde27", "Ciruela!Verde2", owner)[4].ok).toBe(false);
    expect(passwordReady("Ciruela!Verde27", "Ciruela!Verde2", owner)).toBe(false);
  });

  it("los datos de menos de 3 letras no cuentan para la similitud", () => {
    expect(resemblesOwner("Ciruela!Verde27", { first_name: "Al", last_name: "Ro" })).toBe(false);
    expect(resemblesOwner("ab", { first_name: "abraham" })).toBe(false);
    expect(resemblesOwner("Abraham2026", {})).toBe(false);
  });
});
