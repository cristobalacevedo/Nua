import { describe, it, expect } from "vitest";
import { formatCLP, parseCLP, formatUF, parseUF } from "./formatters";

describe("RF03 RF06 Currency Formatters (CLP and UF)", () => {
  describe("formatCLP", () => {
    it("formats large numbers with Chilean thousand separator dots", () => {
      expect(formatCLP(188750144)).toBe("188.750.144");
      expect(formatCLP(450000)).toBe("450.000");
      expect(formatCLP(1000)).toBe("1.000");
    });

    it("handles string representations of numbers", () => {
      expect(formatCLP("188750144")).toBe("188.750.144");
    });

    it("returns empty string for 0, empty string, null and undefined", () => {
      expect(formatCLP(0)).toBe("");
      expect(formatCLP("0")).toBe("");
      expect(formatCLP("")).toBe("");
      expect(formatCLP(null)).toBe("");
      expect(formatCLP(undefined)).toBe("");
    });
  });

  describe("parseCLP", () => {
    it("parses formatted string with dots into a clean integer number", () => {
      expect(parseCLP("188.750.144")).toBe(188750144);
      expect(parseCLP("$ 450.000")).toBe(450000);
      expect(parseCLP("1000")).toBe(1000);
      expect(parseCLP("")).toBe(0);
    });
  });

  describe("formatUF", () => {
    it("formats integer UF values with thousand dots", () => {
      expect(formatUF(4600)).toBe("4.600");
      expect(formatUF(10000)).toBe("10.000");
    });

    it("formats decimal UF values with comma decimals", () => {
      expect(formatUF(4600.5)).toBe("4.600,5");
      expect(formatUF(4600.25)).toBe("4.600,25");
      expect(formatUF("4600.75")).toBe("4.600,75");
    });

    it("returns empty string for 0, empty, null and undefined", () => {
      expect(formatUF(0)).toBe("");
      expect(formatUF("0")).toBe("");
      expect(formatUF("")).toBe("");
      expect(formatUF(null)).toBe("");
      expect(formatUF(undefined)).toBe("");
    });
  });

  describe("parseUF", () => {
    it("parses and formats whole number UF string", () => {
      const res = parseUF("4600");
      expect(res.displayVal).toBe("4.600");
      expect(res.num).toBe(4600);
    });

    it("handles typing decimal dot or comma", () => {
      const dotRes = parseUF("4600.");
      expect(dotRes.displayVal).toBe("4.600,");
      expect(dotRes.num).toBe(4600);

      const commaRes = parseUF("4.600,5");
      expect(commaRes.displayVal).toBe("4.600,5");
      expect(commaRes.num).toBe(4600.5);

      const twoDecRes = parseUF("4.600,25");
      expect(twoDecRes.displayVal).toBe("4.600,25");
      expect(twoDecRes.num).toBe(4600.25);
    });

    it("handles empty string", () => {
      const res = parseUF("");
      expect(res.displayVal).toBe("");
      expect(res.num).toBe(0);
    });
  });
});
