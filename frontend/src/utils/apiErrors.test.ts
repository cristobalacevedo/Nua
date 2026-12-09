import { describe, it, expect } from "vitest";
import { apiErrorCode, apiErrorMessage, apiFieldErrors } from "./apiErrors";

const err = (data: unknown) => ({ response: { data } });

describe("RF02 apiErrorMessage", () => {
  it.each([
    ["detail de DRF", err({ detail: "No encontrado." }), "No encontrado."],
    ["primer error de campo", err({ rut: ["RUT inválido."], email: ["Correo inválido."] }), "RUT inválido."],
    ["non_field_errors", err({ non_field_errors: ["La propiedad ya está arrendada."] }), "La propiedad ya está arrendada."],
    ["campo con texto suelto", err({ price_clp: "Debe ser mayor a 0." }), "Debe ser mayor a 0."],
    ["texto plano", err("Servicio no disponible"), "Servicio no disponible"],
    ["página HTML de nginx", err("<html><body>502 Bad Gateway</body></html>"), "Algo falló"],
    ["texto vacío", err("   "), "Algo falló"],
    ["lista vacía en un campo", err({ rut: [] }), "Algo falló"],
    ["campo con objeto anidado", err({ address: { street: ["x"] } }), "Algo falló"],
    ["error de red sin respuesta", new Error("Network Error"), "Algo falló"],
    ["timeout de axios", { code: "ECONNABORTED", message: "timeout" }, "Algo falló"],
    ["nada", undefined, "Algo falló"],
    ["null", null, "Algo falló"],
  ])("%s", (_name, error, expected) => {
    expect(apiErrorMessage(error, "Algo falló")).toBe(expected);
  });
});

describe("RF02 apiFieldErrors", () => {
  it("el primer mensaje de cada campo, sin detail, non_field_errors ni code", () => {
    expect(
      apiFieldErrors(
        err({
          rut: ["Ya existe.", "Otro."],
          email: "Correo inválido.",
          detail: "x",
          non_field_errors: ["y"],
          code: "plan_limit",
          size: [],
          nested: { a: 1 },
        }),
      ),
    ).toEqual({ rut: "Ya existe.", email: "Correo inválido." });
  });

  it.each([["sin respuesta", new Error("x")], ["texto", err("x")], ["lista", err(["x"])], ["null", null]])(
    "%s: ningún campo",
    (_name, error) => {
      expect(apiFieldErrors(error)).toEqual({});
    },
  );
});

describe("RF02 apiErrorCode", () => {
  it.each([
    [err({ detail: "Límite.", code: "plan_limit" }), "plan_limit"],
    [err({ detail: "Solo lectura.", code: "organization_suspended" }), "organization_suspended"],
    [err({ detail: "x" }), null],
    [err({ code: 403 }), null],
    [err(["plan_limit"]), null],
    [err("plan_limit"), null],
    [new Error("x"), null],
  ])("%#", (error, expected) => {
    expect(apiErrorCode(error)).toBe(expected);
  });
});
