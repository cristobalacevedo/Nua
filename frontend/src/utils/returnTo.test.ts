import { describe, expect, it } from "vitest";
import { loginPath, safeReturnPath } from "./returnTo";

describe("RF01 volver a la página tras ingresar (DEF-25)", () => {
  it.each([
    ["/dashboard", "/dashboard"],
    ["/dashboard/pagos?mes=2026-12", "/dashboard/pagos?mes=2026-12"],
    ["/dashboard/arriendos?arriendo=4f0c#x", "/dashboard/arriendos?arriendo=4f0c#x"],
  ])("DEF-25 acepta una ruta de la app: %s", (value, expected) => {
    expect(safeReturnPath(value)).toBe(expected);
  });

  it.each([
    null,
    "",
    "https://otro.cl/dashboard",
    "//otro.cl/dashboard",
    "/dashboardx",
    "/login",
    "/dashboard\\..\\otro",
    "/dashboard/pagos\nSet-Cookie: x",
    "javascript:alert(1)",
  ])("DEF-25 rechaza lo que no es una ruta de la app: %s", (value) => {
    expect(safeReturnPath(value)).toBeNull();
  });

  it("DEF-25 el login de una sesión expirada lleva la página actual", () => {
    expect(loginPath("expirada", { pathname: "/dashboard/pagos", search: "?mes=2026-12" })).toBe(
      "/login?motivo=expirada&volver=%2Fdashboard%2Fpagos%3Fmes%3D2026-12",
    );
  });

  it("sin página que recordar (el Resumen o fuera de la app) queda solo el motivo", () => {
    expect(loginPath("expirada", { pathname: "/dashboard", search: "" })).toBe("/login?motivo=expirada");
    expect(loginPath("expirada", { pathname: "/activar", search: "" })).toBe("/login?motivo=expirada");
    expect(loginPath(null, { pathname: "/", search: "" })).toBe("/login");
    expect(loginPath(null, { pathname: "/dashboard/gastos", search: "" })).toBe("/login?volver=%2Fdashboard%2Fgastos");
  });
});
