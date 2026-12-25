import { describe, it, expect } from "vitest";
import { feeNote, installmentLabel, installmentsLabel, statementFileProblem, RULE_LABEL, STATUS_LABEL, STATUSES } from "./reconciliation";

const file = (name: string, size = 10) => new File(["x".repeat(size)], name);

describe("RF07 textos y validación de la conciliación", () => {
  it("nombra una cuota o varias por su mes", () => {
    expect(installmentLabel({ due_date: "2027-01-05" })).toBe("Cuota de enero 2027");
    expect(installmentsLabel([{ due_date: "2026-12-05" }])).toBe("Cuota de diciembre 2026");
    expect(installmentsLabel([{ due_date: "2026-11-05" }, { due_date: "2026-12-05" }])).toBe("Cuotas de noviembre y diciembre 2026");
    expect(installmentsLabel([{ due_date: "2026-10-05" }, { due_date: "2026-11-05" }, { due_date: "2026-12-05" }])).toBe(
      "Cuotas de octubre, noviembre y diciembre 2026",
    );
  });

  it("revisa la extensión y el tamaño antes de subir", () => {
    expect(statementFileProblem(null)).toMatch(/Elige/);
    expect(statementFileProblem(file("cartola.csv"))).toBeNull();
    expect(statementFileProblem(file("CARTOLA.XLSX"))).toBeNull();
    expect(statementFileProblem(file("cartola.xls"))).toMatch(/\.xls antiguo/);
    expect(statementFileProblem(file("cartola.pdf"))).toBeNull();
    expect(statementFileProblem(file("comprobante.jpg"))).toMatch(/\.pdf, \.xlsx o \.csv/);
    expect(statementFileProblem(file("vacia.csv", 0))).toMatch(/vacío/);
    const big = file("grande.csv");
    Object.defineProperty(big, "size", { value: 5 * 1024 * 1024 + 1 });
    expect(statementFileProblem(big)).toMatch(/5 MB/);
  });

  it("tiene un texto para cada estado y regla", () => {
    expect(STATUSES.map((s) => STATUS_LABEL[s])).toEqual(["Por confirmar", "Sin coincidencia", "Conciliados", "Descartados"]);
    expect(Object.keys(RULE_LABEL).sort()).toEqual(["amount", "code", "manual", "rut"]);
  });
});

describe("RF08 multa en la conciliación", () => {
  it("dice cuánta multa trae el abono, solo si trae", () => {
    expect(feeNote([{ late_fee: 0 }])).toBe("");
    expect(feeNote([{ late_fee: 20000 }, { late_fee: 5000 }])).toBe(" · incluye $25.000 de multa");
  });
});
