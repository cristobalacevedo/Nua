import { describe, it, expect } from "vitest";
import { passwordReady, passwordRules, resemblesOwner } from "./passwordRules";
import { sessionLifetimeDays } from "./jwt";
import { apiFieldErrors } from "./apiErrors";
import { accessLabel } from "./dates";
import { teamUserSchema } from "./schemas";
import { roleRank } from "./roles";

const ana = { username: "aperez", first_name: "Ana", last_name: "Pérez", email: "ana.perez@nua.cl" };

describe("RF01 reglas de la contraseña (Seguridad)", () => {
  it("sin nada escrito, ninguna regla falla ni se cumple", () => {
    expect(passwordRules("", "", ana).map((r) => r.ok)).toEqual([null, null, null, null, null]);
  });

  it("revisa largo, solo números, parecido a los datos y que coincidan", () => {
    const [length, digits, similar, common, match] = passwordRules("12345678", "1234567", ana);
    expect([length.ok, digits.ok, similar.ok, common.ok, match.ok]).toEqual([true, false, true, null, false]);
    expect(passwordRules("perez2026!", "perez2026!", ana)[2].ok).toBe(false);
  });

  it("se parece si contiene el usuario, el nombre o una parte del correo", () => {
    expect(resemblesOwner("Aperez!99", ana)).toBe(true);
    expect(resemblesOwner("soyAna.perez", ana)).toBe(true);
    expect(resemblesOwner("Ciruela!Verde7", ana)).toBe(false);
    // Partes de menos de tres letras no cuentan ("cl").
    expect(resemblesOwner("Clave!Larga9", ana)).toBe(false);
  });

  it("está lista solo con ambas escritas y ninguna regla en falta", () => {
    expect(passwordReady("Ciruela!Verde7", "Ciruela!Verde7", ana)).toBe(true);
    expect(passwordReady("Ciruela!Verde7", "", ana)).toBe(false);
    expect(passwordReady("corta", "corta", ana)).toBe(false);
  });
});

describe("RF01 sesión y último acceso", () => {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "");
  const token = (payload: object) => `${b64({ alg: "HS256" })}.${b64(payload)}.firma`;

  it("la duración sale de exp − iat del token", () => {
    expect(sessionLifetimeDays(token({ iat: 1000, exp: 1000 + 7 * 86_400 }))).toBe(7);
    expect(sessionLifetimeDays(token({ iat: 1000, exp: 1000 + 3600 }))).toBe(1);
    expect(sessionLifetimeDays(token({ exp: 5000 }))).toBeNull();
    expect(sessionLifetimeDays("no-es-un-token")).toBeNull();
    expect(sessionLifetimeDays(null)).toBeNull();
  });

  it("último acceso con la hora que entrega el backend en la zona de quien consulta", () => {
    expect(accessLabel("2026-11-10T09:12:41.5-03:00", "2026-11-10")).toBe("hoy, 09:12");
    expect(accessLabel("2026-11-09T23:59:00-03:00", "2026-11-10")).toBe("ayer, 23:59");
    expect(accessLabel("2026-10-03T08:05:00-03:00", "2026-11-10")).toBe("3 oct 2026, 08:05");
    expect(accessLabel(null, "2026-11-10")).toBe("todavía no ingresa");
  });
});

describe("RF01 errores por campo de la API", () => {
  it("toma el primer mensaje de cada campo y deja fuera detail y non_field_errors", () => {
    const error = {
      response: {
        data: {
          username: ["Ya existe un usuario con este nombre.", "otro"],
          email: "Correo inválido.",
          detail: "x",
          non_field_errors: ["y"],
        },
      },
    };
    expect(apiFieldErrors(error)).toEqual({ username: "Ya existe un usuario con este nombre.", email: "Correo inválido." });
    expect(apiFieldErrors(new Error("Network Error"))).toEqual({});
  });
});

describe("RF01 usuario de Equipo", () => {
  const valid = {
    first_name: "Rosa",
    last_name: "Díaz",
    email: "rosa@nua.cl",
    rut: "17.456.123-0",
    role: "USER" as const,
    timezone: "America/Santiago",
    password: "",
  };

  it("al agregar pide contraseña inicial de 8 o más; al editar es opcional", () => {
    expect(teamUserSchema("new").safeParse(valid).success).toBe(false);
    expect(teamUserSchema("new").safeParse({ ...valid, password: "Inicial!2026" }).success).toBe(true);
    expect(teamUserSchema("edit").safeParse(valid).success).toBe(true);
    expect(teamUserSchema("edit").safeParse({ ...valid, password: "corta" }).success).toBe(false);
  });

  it("pide el RUT con su dígito verificador (se ingresa con el correo, no con un usuario)", () => {
    const missing = teamUserSchema("edit").safeParse({ ...valid, rut: "" });
    expect(missing.error?.issues[0].message).toBe("Falta el RUT.");
    const wrong = teamUserSchema("edit").safeParse({ ...valid, rut: "17.456.123-9" });
    expect(wrong.error?.issues[0].message).toBe("El dígito verificador no corresponde.");
    expect(teamUserSchema("edit").safeParse({ ...valid, username: "rosa díaz" }).success).toBe(true);
  });

  it("rangos de los roles como en accounts/permissions.py", () => {
    expect(["MASTER", "ADMIN", "SUPERUSER", "USER", "GUEST"].map(roleRank)).toEqual([4, 3, 2, 1, 0]);
  });
});
