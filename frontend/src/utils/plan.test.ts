import { describe, expect, it } from "vitest";
import { SUBSCRIPTION_STATUS, bytesToMegabytes, formatMegabytes, formatPlanPrice, usageLevel, usagePercent } from "./plan";

describe("RF01 plan y uso", () => {
  it("etiqueta y tono de cada estado de la suscripción", () => {
    expect(SUBSCRIPTION_STATUS.active).toEqual({ label: "Al día", signal: false });
    expect(SUBSCRIPTION_STATUS.trial).toEqual({ label: "En prueba", signal: false });
    expect(SUBSCRIPTION_STATUS.past_due.signal).toBe(true);
    expect(SUBSCRIPTION_STATUS.suspended.label).toBe("Suspendida · solo lectura");
    expect(SUBSCRIPTION_STATUS.trial_expired.label).toBe("Prueba terminada · solo lectura");
  });

  it("uso contra el límite: holgado, cerca (90 %), al límite y sin límite", () => {
    expect(usageLevel(10, 25)).toBe("ok");
    expect(usageLevel(23, 25)).toBe("near");
    expect(usageLevel(25, 25)).toBe("full");
    expect(usageLevel(30, 25)).toBe("full"); // Nua bajó el límite: no se borra nada
    expect(usageLevel(500, null)).toBe("unlimited");
    expect(usagePercent(12, 24)).toBe(50);
    expect(usagePercent(30, 25)).toBe(100);
    expect(usagePercent(3, null)).toBe(0);
  });

  it("almacenamiento y precio en español de Chile", () => {
    expect(formatMegabytes(850)).toBe("850 MB");
    expect(formatMegabytes(2048)).toBe("2 GB");
    expect(formatMegabytes(2028)).toBe("2 GB");
    expect(formatMegabytes(1945)).toBe("1,9 GB");
    expect(formatMegabytes(0.5)).toBe("0,5 MB");
    expect(bytesToMegabytes(5 * 1024 * 1024)).toBe(5);
    expect(formatPlanPrice("2.50")).toBe("2,5 UF");
    expect(formatPlanPrice("4.00")).toBe("4 UF");
    expect(formatPlanPrice("0.80")).toBe("0,8 UF");
  });
});
