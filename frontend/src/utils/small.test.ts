import { describe, it, expect, vi, afterEach } from "vitest";
import fc from "fast-check";
import { decodeJwt, sessionLifetimeDays } from "./jwt";
import { parseActivationFragment } from "./activation";
import { ROLES, accountRank, accountRoleLabel, roleLabel, roleRank } from "./roles";
import { EXPENSE_CATEGORIES, categoryLabel, periodStart } from "./expenses";
import { prefersReducedMotion, scrollToSection } from "./motion";
import { paymentStatus } from "./installments";
import { addDays } from "./dates";

// Pruebas unitarias de los utils pequeños (anexos/plan-pruebas-automatizadas.md, sección 4.2).

const b64url = (value: object) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const token = (payload: object) => `${b64url({ alg: "HS256" })}.${b64url(payload)}.firma`;

describe("jwt", () => {
  it("lee el payload, también con caracteres no ASCII y base64url", () => {
    expect(decodeJwt(token({ user_id: "abc", name: "Pía Núñez", exp: 10 }))).toEqual({ user_id: "abc", name: "Pía Núñez", exp: 10 });
  });

  it.each(["", "sin-puntos", "a.b.c", "a.%%%.c", `${b64url({})}.${btoa("no es json")}.x`])("token ilegible %#: null", (value) => {
    expect(decodeJwt(value)).toBeNull();
  });

  it("la duración de la sesión es exp − iat en días, al menos uno", () => {
    expect(sessionLifetimeDays(token({ iat: 0, exp: 7 * 86_400 }))).toBe(7);
    expect(sessionLifetimeDays(token({ iat: 0, exp: 15 * 60 }))).toBe(1);
    expect(sessionLifetimeDays(token({ iat: 100, exp: 100 }))).toBeNull();
    expect(sessionLifetimeDays(token({ iat: 100 }))).toBeNull();
    expect(sessionLifetimeDays(null)).toBeNull();
  });
});

describe("enlace de activación", () => {
  it("separa el uid del token y quita el #", () => {
    expect(parseActivationFragment("#3f2a9c0e41b54d2c8b7a6e5f4d3c2b1a.cxyz12-abc123def")).toEqual({
      uid: "3f2a9c0e41b54d2c8b7a6e5f4d3c2b1a",
      token: "cxyz12-abc123def",
    });
    expect(parseActivationFragment("  abc.d1-e2  ")).toEqual({ uid: "abc", token: "d1-e2" });
  });

  it.each(["", "#", "#.tok-en", "#uid.", "#uid", "#uid.token-sin-forma-", "#uid.sinGuion", "#u id.a-b", "#uid.a-b.c", "#<script>.a-b"])(
    "rechaza %j",
    (hash) => {
      expect(parseActivationFragment(hash)).toBeNull();
    },
  );
});

describe("roles", () => {
  it("rangos y etiquetas como en el backend (accounts/permissions.py)", () => {
    expect(ROLES.map((r) => [r.id, r.rank, r.label])).toEqual([
      ["MASTER", 4, "Titular"],
      ["ADMIN", 3, "Administrador"],
      ["SUPERUSER", 2, "Supervisor"],
      ["USER", 1, "Corredor"],
      ["GUEST", 0, "Invitado"],
    ]);
    expect(roleRank("DESCONOCIDO")).toBe(0);
    expect(roleLabel("DESCONOCIDO")).toBe("DESCONOCIDO");
  });

  it("el superusuario de Django tiene rango de titular y se marca en la etiqueta", () => {
    expect(accountRank({ role: "GUEST", is_superuser: true })).toBe(4);
    expect(accountRank({ role: "ADMIN" })).toBe(3);
    expect(accountRoleLabel({ role: "ADMIN", is_superuser: true })).toBe("Administrador (superusuario)");
    expect(accountRoleLabel({ role: "USER" })).toBe("Corredor");
  });
});

describe("gastos", () => {
  it("categorías del backend con «Impuestos» mostrada como Contribuciones", () => {
    expect(EXPENSE_CATEGORIES.map((c) => c.value)).toEqual(["Mantenimiento", "Reparación", "Impuestos", "Seguros", "Otros"]);
    expect(categoryLabel("Impuestos")).toBe("Contribuciones");
    expect(categoryLabel("Otra")).toBe("Otra");
  });

  it.each([
    ["3m", "2026-03-15", "2026-01-01"],
    ["3m", "2026-01-31", "2025-11-01"],
    ["12m", "2026-12-08", "2026-01-01"],
    ["12m", "2026-02-28", "2025-03-01"],
    ["anio", "2026-12-08", "2026-01-01"],
    ["todo", "2026-12-08", null],
  ] as const)("período %s con hoy %s parte el %s", (period, today, expected) => {
    expect(periodStart(period, today)).toBe(expected);
  });
});

describe("movimiento", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("desplaza suave salvo que se prefiera menos movimiento", () => {
    const section = document.createElement("section");
    section.id = "destino";
    section.scrollIntoView = vi.fn();
    document.body.appendChild(section);
    for (const reduce of [false, true]) {
      vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduce && query.includes("reduce") }));
      expect(prefersReducedMotion()).toBe(reduce);
      scrollToSection("destino");
      expect(section.scrollIntoView).toHaveBeenLastCalledWith({ behavior: reduce ? "auto" : "smooth" });
    }
    expect(() => scrollToSection("no-existe")).not.toThrow();
    section.remove();
  });
});

describe("estado de una cuota", () => {
  const dates = fc.date({ min: new Date("2000-01-01T00:00:00Z"), max: new Date("2080-01-01T00:00:00Z"), noInvalidDate: true }).map((d) => d.toISOString().slice(0, 10));

  it("bordes: vence ayer, hoy y mañana; pagada antes, el día o después", () => {
    const today = "2026-12-08";
    expect(paymentStatus({ due_date: "2026-12-07", payment_date: null }, today)).toBe("overdue");
    expect(paymentStatus({ due_date: "2026-12-08", payment_date: null }, today)).toBe("pending");
    expect(paymentStatus({ due_date: "2026-12-09", payment_date: null }, today)).toBe("pending");
    expect(paymentStatus({ due_date: "2026-12-08", payment_date: "2026-12-08" }, today)).toBe("ok");
    expect(paymentStatus({ due_date: "2026-12-08", payment_date: "2026-12-09" }, today)).toBe("late");
    expect(paymentStatus({ due_date: "2026-12-07", payment_date: null, voided: true }, today)).toBe("voided");
  });

  it("con datos generados: pagada manda sobre sin efecto, y sin pagar depende solo de hoy", () => {
    fc.assert(
      fc.property(dates, fc.integer({ min: -60, max: 60 }), fc.option(fc.integer({ min: -60, max: 60 })), fc.boolean(), (due, todayOffset, paidOffset, voided) => {
        const today = addDays(due, todayOffset);
        const payment_date = paidOffset === null ? null : addDays(due, paidOffset);
        const status = paymentStatus({ due_date: due, payment_date, voided }, today);
        if (payment_date) expect(status).toBe(paidOffset! > 0 ? "late" : "ok");
        else if (voided) expect(status).toBe("voided");
        else expect(status).toBe(todayOffset > 0 ? "overdue" : "pending");
      }),
    );
  });
});
