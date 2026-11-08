import { describe, it, expect } from "vitest";
import { capitalize, countWords, numberWord, plural } from "./text";

describe("texto del Libro", () => {
  it("escribe las cantidades hasta diez en palabras", () => {
    expect(countWords(2, "arriendo", "arriendos")).toBe("dos arriendos");
    expect(countWords(1, "arriendo", "arriendos")).toBe("un arriendo");
    expect(countWords(1, "cuota", "cuotas", { feminine: true })).toBe("una cuota");
    expect(countWords(0, "contrato", "contratos")).toBe("cero contratos");
    expect(countWords(14, "cuota", "cuotas", { feminine: true })).toBe("14 cuotas");
    expect(numberWord(10)).toBe("diez");
  });

  it("elige singular o plural y pone mayúscula inicial", () => {
    expect(plural(1, "día", "días")).toBe("día");
    expect(plural(3, "día", "días")).toBe("días");
    expect(capitalize("tres cuotas")).toBe("Tres cuotas");
    expect(capitalize("")).toBe("");
  });
});
