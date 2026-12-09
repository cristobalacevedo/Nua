import { describe, it, expect } from "vitest";
import {
  formatShortDate, formatMediumDate, formatLongDate, formatDayMonth,
  addMonths, addDays, daysBetween, dueLabel, daysAgoLabel, formatWeekdayDate, monthNameFromISO,
} from "./dates";
import { formatAddress, formatMoney } from "./formatters";

describe("RF13 formatos de fecha del Libro", () => {
  it("formatea fechas ISO sin pasar por UTC", () => {
    expect(formatShortDate("2026-11-03")).toBe("03 nov");
    expect(formatMediumDate("2026-04-03")).toBe("3 abr 2026");
    expect(formatLongDate("2026-11-30")).toBe("30 de noviembre de 2026");
    expect(formatDayMonth("2026-12-01")).toBe("1 de diciembre");
  });

  it("acepta fechas con hora (las corta) y rechaza textos que no son fechas", () => {
    expect(formatShortDate("2026-09-05T14:30:00Z")).toBe("05 sep");
    expect(() => formatShortDate("05/09/2026")).toThrow(RangeError);
  });
});

describe("RF13 addMonths, igual que relativedelta del backend", () => {
  it("mantiene el día cuando existe", () => {
    expect(addMonths("2026-04-03", 0)).toBe("2026-04-03");
    expect(addMonths("2026-04-03", 11)).toBe("2027-03-03");
  });

  it("usa el último día del mes cuando el día no existe", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29"); // bisiesto
    expect(addMonths("2026-08-31", 1)).toBe("2026-09-30");
    // Cada cuota se calcula desde el inicio, no desde la anterior: marzo vuelve al 31.
    expect(addMonths("2026-01-31", 2)).toBe("2026-03-31");
  });

  it("cruza años hacia adelante y hacia atrás", () => {
    expect(addMonths("2025-12-10", 1)).toBe("2026-01-10");
    expect(addMonths("2026-01-15", -2)).toBe("2025-11-15");
  });
});

describe("RF13 días entre fechas", () => {
  it("suma días y cuenta la diferencia", () => {
    expect(addDays("2027-04-03", -1)).toBe("2027-04-02");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysBetween("2026-11-03", "2026-11-09")).toBe(6);
    expect(daysBetween("2026-11-09", "2026-11-03")).toBe(-6);
  });
});

describe("RF13 dueLabel", () => {
  const hoy = "2026-11-09";
  it("describe el plazo de una cuota respecto de hoy", () => {
    expect(dueLabel("2026-11-03", hoy)).toBe("6 días de atraso");
    expect(dueLabel("2026-11-08", hoy)).toBe("1 día de atraso");
    expect(dueLabel("2026-11-09", hoy)).toBe("hoy");
    expect(dueLabel("2026-11-10", hoy)).toBe("mañana");
    expect(dueLabel("2026-11-12", hoy)).toBe("en 3 días");
  });
});

describe("RF13 daysAgoLabel", () => {
  it("describe cuánto tiempo pasó", () => {
    expect(daysAgoLabel("2026-11-09", "2026-11-09")).toBe("hoy");
    expect(daysAgoLabel("2026-11-08", "2026-11-09")).toBe("hace 1 día");
    expect(daysAgoLabel("2026-10-17", "2026-11-09")).toBe("hace 23 días");
  });
});

describe("RF13 formatMoney", () => {
  it("siempre muestra el signo peso, también para cero y negativos", () => {
    expect(formatMoney(8420000)).toBe("$8.420.000");
    expect(formatMoney(0)).toBe("$0");
    expect(formatMoney(null)).toBe("$0");
    expect(formatMoney(-95000)).toBe("−$95.000");
    expect(formatMoney(480000.6)).toBe("$480.001");
  });
});

describe("RF13 fechas y direcciones del Resumen", () => {
  it("antetítulo con el día de la semana", () => {
    expect(formatWeekdayDate("2026-11-09")).toBe("Lunes 9 de noviembre de 2026");
    expect(formatWeekdayDate("2026-11-08")).toBe("Domingo 8 de noviembre de 2026");
    expect(formatWeekdayDate("2027-01-06")).toBe("Miércoles 6 de enero de 2027");
  });

  it("nombre del mes desde una fecha o un período", () => {
    expect(monthNameFromISO("2026-09-15")).toBe("septiembre");
    expect(monthNameFromISO("2026-12")).toBe("diciembre");
  });

  it("dirección con el depto u oficina si lo hay", () => {
    expect(formatAddress({ address: "Av. Italia 1420", unit: "depto 52" })).toBe("Av. Italia 1420, depto 52");
    expect(formatAddress({ address: "Los Leones 2270", unit: "" })).toBe("Los Leones 2270");
  });
});
