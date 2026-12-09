import { describe, expect, it } from "vitest";
import { accessLabel, formatNumericDate, monthShortFromPeriod, parseNumericDate } from "./dates";
import { INSTALLMENT_STATUS_LABEL, RENTAL_STATUS_LABEL, paymentStatus } from "./installments";
import { SUBSCRIPTION_STATUS, formatMegabytes, formatPlanPrice, usageLevel, usagePercent } from "./plan";

// Bordes que las pruebas de mutación (Stryker, fase P6) encontraron sin probar: un mutante que cambia `>=` por `>`
// o borra un texto sobrevivía porque ninguna prueba miraba justo ese caso.

describe("RF05 RF13 fechas en los bordes", () => {
  it("el mes abreviado solo existe del 01 al 12, y sin período no falla", () => {
    expect(monthShortFromPeriod("2026-01")).toBe("Ene");
    expect(monthShortFromPeriod("2026-00")).toBe("2026-00");
    expect(monthShortFromPeriod("2026-13")).toBe("2026-13");
    expect(monthShortFromPeriod(undefined as unknown as string)).toBeUndefined();
  });

  it("DD/MM/AAAA: solo la forma exacta y fechas que existen", () => {
    expect(parseNumericDate("5/11/2026")).toBe("2026-11-05");
    expect(parseNumericDate(" 05/11/2026 ")).toBe("2026-11-05");
    expect(parseNumericDate("29/02/2028")).toBe("2028-02-29");
    expect(parseNumericDate("1/1/1000")).toBe("1000-01-01");
    for (const text of ["x05/11/2026", "05/11/2026x", "31/02/2026", "00/11/2026", "32/01/2026", "15/00/2026", "15/13/2026", "05/11/0999"]) {
      expect(parseNumericDate(text), text).toBeNull();
    }
    // El año de dos dígitos solo con shortYear (20AA).
    expect(parseNumericDate("05/11/26")).toBeNull();
    expect(parseNumericDate("05/11/26", { shortYear: true })).toBe("2026-11-05");
    expect(formatNumericDate("2026-11-05")).toBe("05/11/2026");
    expect(formatNumericDate("")).toBe("");
  });

  it("último acceso: hoy, ayer, otra fecha o todavía no ingresa", () => {
    expect(accessLabel(null, "2026-11-10")).toBe("todavía no ingresa");
    expect(accessLabel("2026-11-10T09:1", "2026-11-10")).toBe("todavía no ingresa");
    expect(accessLabel("2026-11-10T09:12", "2026-11-10")).toBe("hoy, 09:12");
    expect(accessLabel("2026-11-09T18:40:00-03:00", "2026-11-10")).toBe("ayer, 18:40");
    expect(accessLabel("2026-11-03T10:02:00-03:00", "2026-11-10")).toMatch(/^3 nov\.? 2026, 10:02$/);
  });
});

describe("RF05 RF07 estado y textos de las cuotas", () => {
  it("cada estado de la cuota y del contrato tiene su texto", () => {
    expect(INSTALLMENT_STATUS_LABEL).toEqual({
      ok: "pagada a tiempo", late: "pagada con atraso", overdue: "impaga", pending: "por vencer",
      voided: "sin efecto", none: "sin contrato",
    });
    expect(RENTAL_STATUS_LABEL).toEqual({ current: "Vigente", ending: "Por terminar", upcoming: "Por comenzar", ended: "Finalizado" });
  });

  it("pagada el mismo día que vence es a tiempo; sin efecto solo si no está pagada", () => {
    expect(paymentStatus({ due_date: "2026-11-05", payment_date: "2026-11-05" }, "2026-11-10")).toBe("ok");
    expect(paymentStatus({ due_date: "2026-11-05", payment_date: "2026-11-06" }, "2026-11-10")).toBe("late");
    expect(paymentStatus({ due_date: "2026-11-05", payment_date: "2026-11-05", voided: true }, "2026-11-10")).toBe("ok");
    expect(paymentStatus({ due_date: "2026-11-05", payment_date: null, voided: true }, "2026-11-10")).toBe("voided");
    expect(paymentStatus({ due_date: "2026-11-10", payment_date: null }, "2026-11-10")).toBe("pending");
    expect(paymentStatus({ due_date: "2026-11-09", payment_date: null }, "2026-11-10")).toBe("overdue");
  });
});

describe("RF01 plan y uso en los bordes", () => {
  it("todos los estados de la suscripción, con su tono", () => {
    expect(SUBSCRIPTION_STATUS).toEqual({
      active: { label: "Al día", signal: false },
      trial: { label: "En prueba", signal: false },
      trial_expired: { label: "Prueba terminada · solo lectura", signal: true },
      past_due: { label: "Pago pendiente", signal: true },
      suspended: { label: "Suspendida · solo lectura", signal: true },
      cancelled: { label: "Cancelada", signal: true },
    });
  });

  it("el 90 % exacto ya está cerca; un límite de cero está lleno", () => {
    expect(usageLevel(9, 10)).toBe("near");
    expect(usageLevel(8, 10)).toBe("ok");
    expect(usageLevel(0, 0)).toBe("full");
    expect(usagePercent(0, 0)).toBe(100);
    expect(usagePercent(2, 0)).toBe(100);
    expect(usagePercent(1, -5)).toBe(0);
    expect(usagePercent(3, null)).toBe(0);
  });

  it("almacenamiento justo en 1 GB y en 10 MB, y el precio con dos decimales como máximo", () => {
    expect(formatMegabytes(1024)).toBe("1 GB");
    expect(formatMegabytes(1023)).toBe("1023 MB");
    expect(formatMegabytes(10)).toBe("10 MB");
    expect(formatMegabytes(9.5)).toBe("9,5 MB");
    expect(formatMegabytes(10.4)).toBe("10 MB");
    expect(formatPlanPrice("1.125")).toBe("1,13 UF");
  });
});
