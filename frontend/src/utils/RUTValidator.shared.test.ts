import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { cleanRUT, formatRUT, getRUTBody, getRUTDigit, validateRUT } from "./RUTValidator";
import { RUT_CASES } from "../test/sharedData";

/** Dígito verificador módulo 11, escrito aparte del código que se prueba. */
const checkDigit = (body: number): string => {
  let sum = 0;
  let factor = 2;
  for (const digit of String(body).split("").reverse()) {
    sum += Number(digit) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const rest = 11 - (sum % 11);
  return rest === 11 ? "0" : rest === 10 ? "K" : String(rest);
};
const dotted = (body: number) => body.toLocaleString("es-CL").replace(/,/g, ".");
const bodies = fc.integer({ min: 1_000_000, max: 99_999_999 });

describe("RF03 RUT con la tabla compartida con el backend (testdata/rut.json)", () => {
  it.each(RUT_CASES.valid)("válido: $case", ({ input, canonical }) => {
    expect(validateRUT(input)).toBe(true);
    // El mismo formato canónico que guarda el backend (format_rut).
    expect(formatRUT(input)).toBe(canonical);
    expect(validateRUT(canonical)).toBe(true);
  });

  it.each(RUT_CASES.invalid)("inválido: $case", ({ input }) => {
    expect(validateRUT(input)).toBe(false);
  });
});

describe("RF03 RUT con datos generados", () => {
  it("todo cuerpo con su verificador es válido y se formatea igual, se escriba como se escriba", () => {
    fc.assert(
      fc.property(bodies, (body) => {
        const dv = checkDigit(body);
        const canonical = `${dotted(body)}-${dv}`;
        for (const written of [canonical, `${body}-${dv}`, `${body}${dv}`, `${body}${dv.toLowerCase()}`]) {
          expect(validateRUT(written)).toBe(true);
          expect(formatRUT(written)).toBe(canonical);
        }
        expect(getRUTBody(canonical)).toBe(String(body));
        expect(getRUTDigit(canonical)).toBe(dv);
      }),
    );
  });

  it("cualquier otro verificador es inválido", () => {
    fc.assert(
      fc.property(bodies, fc.constantFrom(..."0123456789K".split("")), (body, dv) => {
        fc.pre(dv !== checkDigit(body));
        expect(validateRUT(`${body}-${dv}`)).toBe(false);
      }),
    );
  });

  it("limpiar y formatear no fallan con cualquier texto y formatear dos veces da lo mismo", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 20 }), (text) => {
        expect(cleanRUT(cleanRUT(text))).toBe(cleanRUT(text));
        expect(formatRUT(formatRUT(text))).toBe(formatRUT(text));
        expect(typeof validateRUT(text)).toBe("boolean");
      }),
      { numRuns: 300 },
    );
  });

  it("mientras se escribe, el formato no salta: cada tecla agrega a lo anterior", () => {
    fc.assert(
      fc.property(bodies, (body) => {
        const typed = `${body}${checkDigit(body)}`;
        let previous = "";
        for (let i = 1; i <= typed.length; i++) {
          const shown = formatRUT(typed.slice(0, i));
          expect(cleanRUT(shown)).toBe(typed.slice(0, i).replace(/^0+(?=\d)/, ""));
          previous = shown;
        }
        expect(previous).toBe(`${dotted(body)}-${checkDigit(body)}`);
      }),
    );
  });
});
