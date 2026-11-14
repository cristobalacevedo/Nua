import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { consoleApi, refreshSession } from "./api";
import { attentionText, auditAction, formatUf } from "./labels";
import { groupSecret } from "./pages/LoginPage";
import { IDLE_LIMIT_MS, isIdle, useConsoleSession } from "./session";

const unauthorized = (config: InternalAxiosRequestConfig) =>
  new AxiosError("401", "ERR_BAD_REQUEST", config, null, {
    status: 401,
    statusText: "Unauthorized",
    data: { detail: "Token inválido" },
    headers: {},
    config,
  });

describe("sesión de la consola", () => {
  it("se cierra a los 15 minutos sin actividad", () => {
    const now = Date.now();
    expect(IDLE_LIMIT_MS).toBe(15 * 60 * 1000);
    expect(isIdle(now - 14 * 60 * 1000, now)).toBe(false);
    expect(isIdle(now - 15 * 60 * 1000, now)).toBe(true);
  });

  it("se guarda en sessionStorage, no en localStorage", () => {
    useConsoleSession.getState().setTokens({ access: "a1", refresh: "r1" });
    expect(sessionStorage.getItem("nua-consola-sesion")).toContain("a1");
    expect(localStorage.getItem("nua-consola-sesion")).toBeNull();
    useConsoleSession.getState().clear();
  });
});

describe("textos de la consola", () => {
  it("formatea UF, acciones y avisos", () => {
    expect(formatUf("2.50")).toBe("2,5 UF");
    expect(formatUf(1.25)).toBe("1,25 UF");
    expect(auditAction("subscription.suspend")).toMatchObject({ label: "Suspendió la suscripción", signal: true });
    expect(auditAction("otra.cosa")).toEqual({ label: "otra.cosa", group: "Otras" });
    const org = { id: 1, display_name: "X", kind: "legal" as const, rut: "", plan: null };
    expect(attentionText({ organization: org, kind: "property_limit", used: 150, limit: 150, full: true }).what).toBe(
      "Llegó al límite de propiedades",
    );
    expect(attentionText({ organization: org, kind: "past_due" }).signal).toBe(true);
    expect(groupSecret("ABCDEFGHIJKLMNOP")).toBe("ABCD EFGH IJKL MNOP");
  });
});

describe("cliente de la API de la consola", () => {
  let refreshCalls = 0;
  let refreshFails = false;
  const original = consoleApi.defaults.adapter;

  beforeEach(() => {
    refreshCalls = 0;
    refreshFails = false;
    useConsoleSession.getState().setTokens({ access: "viejo", refresh: "r-viejo" });
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "auth/refresh/") {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 10));
        if (refreshFails) throw unauthorized(config);
        return { data: { access: "nuevo", refresh: "r-nuevo" }, status: 200, statusText: "OK", headers: {}, config };
      }
      if (config.headers.Authorization !== "Bearer nuevo") throw unauthorized(config);
      return { data: { url: config.url }, status: 200, statusText: "OK", headers: {}, config };
    };
    consoleApi.defaults.adapter = adapter;
  });

  afterEach(() => {
    consoleApi.defaults.adapter = original;
    useConsoleSession.getState().clear();
  });

  it("renueva el token una sola vez aunque fallen varias peticiones a la vez", async () => {
    const [a, b, c] = await Promise.all([consoleApi.get("summary/"), consoleApi.get("plans/"), consoleApi.get("me/")]);
    expect([a.data.url, b.data.url, c.data.url]).toEqual(["summary/", "plans/", "me/"]);
    expect(refreshCalls).toBe(1);
    expect(useConsoleSession.getState()).toMatchObject({ access: "nuevo", refresh: "r-nuevo" });
  });

  it("si la renovación falla, cierra la sesión", async () => {
    refreshFails = true;
    await expect(consoleApi.get("summary/")).rejects.toThrow();
    expect(useConsoleSession.getState().access).toBeNull();
    expect(await refreshSession()).toBeNull(); // sin refresh, no intenta
  });
});
