import { describe, it, expect } from "vitest";
import { previewInstallments, suggestedProration } from "./NewRentalPanel";

describe("vista previa de las cuotas del contrato", () => {
  it("vence el mismo día de cada mes, como relativedelta, y prorratea solo la primera", () => {
    const cuotas = previewInstallments({
      startDate: "2026-01-31",
      priceClp: 500000,
      durationMonths: 3,
      isProrated: true,
      proratedAmount: 16129,
    });
    expect(cuotas).toEqual([
      { number: 1, dueDate: "2026-01-31", amount: 16129 },
      { number: 2, dueDate: "2026-02-28", amount: 500000 },
      { number: 3, dueDate: "2026-03-31", amount: 500000 },
    ]);
  });

  it("sin monto o sin fecha no hay calendario", () => {
    const base = { durationMonths: 12, isProrated: false, proratedAmount: null };
    expect(previewInstallments({ ...base, startDate: "", priceClp: 450000 })).toEqual([]);
    expect(previewInstallments({ ...base, startDate: "2026-12-01", priceClp: null })).toEqual([]);
  });

  it("sugiere la primera cuota por los días que quedan del mes de inicio", () => {
    expect(suggestedProration("2026-11-16", 450000)).toEqual({ amount: 225000, days: 15, monthDays: 30 });
    expect(suggestedProration("2026-02-01", 280000)).toEqual({ amount: 280000, days: 28, monthDays: 28 });
    expect(suggestedProration("", 450000)).toBeNull();
  });
});
