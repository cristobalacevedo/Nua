import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { addDays, addMonths, daysAgoLabel, dueLabel, toLocalISODate } from "./dates";
import { MES_CASES } from "../test/sharedData";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const isoDates = fc.date({ min: new Date("1990-01-01T00:00:00Z"), max: new Date("2090-12-31T00:00:00Z"), noInvalidDate: true }).map(iso);
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

describe("RF05 addMonths con la tabla compartida con relativedelta (testdata/meses.json)", () => {
  it.each(MES_CASES)("$date + $months meses = $expected", ({ date, months, expected }) => {
    expect(addMonths(date, months)).toBe(expected);
  });
});

describe("RF05 addMonths con datos generados", () => {
  it("cae en el mes pedido, con el mismo día o el último del mes", () => {
    fc.assert(
      fc.property(isoDates, fc.integer({ min: -240, max: 240 }), (date, months) => {
        const [y, m, d] = date.split("-").map(Number);
        const index = y * 12 + (m - 1) + months;
        const [ty, tm] = [Math.floor(index / 12), (index % 12) + 1];
        expect(addMonths(date, months)).toBe(
          `${String(ty).padStart(4, "0")}-${String(tm).padStart(2, "0")}-${String(Math.min(d, lastDay(ty, tm))).padStart(2, "0")}`,
        );
      }),
    );
  });

  it("sumar cero meses no cambia la fecha", () => {
    fc.assert(
      fc.property(isoDates, (date) => {
        expect(addMonths(date, 0)).toBe(date);
      }),
    );
  });
});

describe("RF05 addDays y las etiquetas de plazo", () => {
  it("sumar días y restarlos vuelve a la fecha", () => {
    fc.assert(
      fc.property(isoDates, fc.integer({ min: -2000, max: 2000 }), (date, days) => {
        expect(addDays(addDays(date, days), -days)).toBe(date);
      }),
    );
  });

  it("dueLabel y daysAgoLabel leen la diferencia en días", () => {
    fc.assert(
      fc.property(isoDates, fc.integer({ min: -400, max: 400 }), (today, offset) => {
        const due = addDays(today, -offset); // offset > 0: vencida hace `offset` días
        const label = dueLabel(due, today);
        if (offset > 1) expect(label).toBe(`${offset} días de atraso`);
        else if (offset === 1) expect(label).toBe("1 día de atraso");
        else if (offset === 0) expect(label).toBe("hoy");
        else if (offset === -1) expect(label).toBe("mañana");
        else expect(label).toBe(`en ${-offset} días`);
        expect(daysAgoLabel(due, today)).toBe(offset <= 0 ? "hoy" : offset === 1 ? "hace 1 día" : `hace ${offset} días`);
      }),
    );
  });
});

describe("RF05 toLocalISODate: el día de la zona del usuario, no el de UTC", () => {
  it("a medianoche UTC, Santiago todavía está en el día anterior e Isla de Pascua también", () => {
    const midnightUtc = new Date("2026-03-01T02:30:00Z");
    expect(toLocalISODate(midnightUtc, "UTC")).toBe("2026-03-01");
    expect(toLocalISODate(midnightUtc, "America/Santiago")).toBe("2026-02-28");
    expect(toLocalISODate(midnightUtc, "Pacific/Easter")).toBe("2026-02-28");
    expect(toLocalISODate(midnightUtc, "Asia/Tokyo")).toBe("2026-03-01");
  });

  it("con cualquier instante y zona, el día difiere a lo más en uno del de UTC", () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date("2000-01-01T00:00:00Z"), max: new Date("2080-01-01T00:00:00Z"), noInvalidDate: true }),
        fc.constantFrom("America/Santiago", "Pacific/Easter", "UTC", "America/Lima", "Europe/Madrid", "Pacific/Kiritimati"),
        (instant, zone) => {
          const local = toLocalISODate(instant, zone);
          expect(local).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          expect([addDays(iso(instant), -1), iso(instant), addDays(iso(instant), 1)]).toContain(local);
        },
      ),
    );
  });

  it("una zona inválida usa la del navegador en vez de fallar", () => {
    expect(toLocalISODate(new Date(2026, 4, 9, 12), "No/Existe")).toBe("2026-05-09");
  });
});
