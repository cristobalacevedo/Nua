import { describe, it, expect } from "vitest";
import {
  MONTHS_ES_SHORT, monthShortFromPeriod, toLocalISODate, timeZoneOffsetLabel, TIMEZONE_OPTIONS,
} from "./dates";

describe("RF13 meses en español latinoamericano", () => {
  it("usa abreviaturas fijas de tres letras", () => {
    expect(MONTHS_ES_SHORT).toEqual(["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"]);
  });

  it("convierte un periodo AAAA-MM en su mes abreviado", () => {
    expect(monthShortFromPeriod("2026-08")).toBe("Ago");
    expect(monthShortFromPeriod("2026-12")).toBe("Dic");
    expect(monthShortFromPeriod("sin formato")).toBe("sin formato");
  });
});

describe("RF13 toLocalISODate", () => {
  it("sin zona usa el día local del navegador, no el UTC", () => {
    expect(toLocalISODate(new Date(2026, 10, 5, 23, 30))).toBe("2026-11-05");
    expect(toLocalISODate(new Date(2026, 0, 1, 0, 5))).toBe("2026-01-01");
  });

  it("con zona usa el día en la zona del usuario", () => {
    // 02:00 UTC del 6 de noviembre: en Santiago (UTC-3, horario de verano) aún es el 5.
    const instant = new Date("2026-11-06T02:00:00Z");
    expect(toLocalISODate(instant, "America/Santiago")).toBe("2026-11-05");
    expect(toLocalISODate(instant, "UTC")).toBe("2026-11-06");
    expect(toLocalISODate(instant, "Europe/Madrid")).toBe("2026-11-06");
  });

  it("con una zona inválida cae al día local del navegador", () => {
    const d = new Date(2026, 10, 5, 12, 0);
    expect(toLocalISODate(d, "Marte/Olympus")).toBe("2026-11-05");
  });
});

describe("RF13 zonas horarias ofrecidas", () => {
  it("incluye las tres zonas de Chile y todas son válidas para Intl", () => {
    const values = TIMEZONE_OPTIONS.map((o) => o.value);
    expect(values).toEqual(expect.arrayContaining(["America/Santiago", "America/Punta_Arenas", "Pacific/Easter"]));
    for (const value of values) {
      expect(() => new Intl.DateTimeFormat("es-CL", { timeZone: value })).not.toThrow();
    }
  });

  it("muestra el desfase vigente (con horario de verano)", () => {
    expect(timeZoneOffsetLabel("America/Santiago", new Date("2026-12-15T12:00:00Z"))).toBe("GMT-3");
    expect(timeZoneOffsetLabel("America/Santiago", new Date("2026-07-15T12:00:00Z"))).toBe("GMT-4");
    // Según la versión de ICU, UTC se escribe "GMT" o "GMT+0".
    expect(timeZoneOffsetLabel("UTC")).toMatch(/^GMT(\+0)?$/);
  });
});
