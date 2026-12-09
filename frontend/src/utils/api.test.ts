import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { AxiosError, AxiosHeaders, type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import { api, apiStatus } from "./api";
import { useAuthStore } from "../store/useAuthStore";

// Interceptores del cliente HTTP (anexos/plan-pruebas-automatizadas.md, sección 4.2): el Bearer, el cierre
// de sesión ante un 401 y ante una corredora cancelada. La red se reemplaza por un adaptador de axios.

type Reply = { status: number; data?: unknown } | "network";
let reply: Reply = { status: 200, data: {} };
let lastRequest: InternalAxiosRequestConfig | null = null;

const adapter: AxiosAdapter = async (config) => {
  lastRequest = config;
  if (reply === "network") throw new AxiosError("Network Error", "ERR_NETWORK", config);
  const response = { data: reply.data, status: reply.status, statusText: "", headers: {}, config, request: {} };
  if (reply.status >= 400) throw new AxiosError("Error", "ERR_BAD_RESPONSE", config, {}, response);
  return response;
};

const originalAdapter = api.defaults.adapter;
const originalLocation = window.location;
let location: { pathname: string; search: string; href: string };

const user = { id: "u1", username: "u", email: "u@ejemplo.cl" };

beforeEach(() => {
  api.defaults.adapter = adapter;
  location = { pathname: "/dashboard/arriendos", search: "?filtro=atrasados", href: "" };
  Object.defineProperty(window, "location", { value: location, configurable: true, writable: true });
  useAuthStore.getState().logout();
  reply = { status: 200, data: {} };
  lastRequest = null;
});

afterEach(() => {
  api.defaults.adapter = originalAdapter;
  Object.defineProperty(window, "location", { value: originalLocation, configurable: true, writable: true });
  useAuthStore.getState().logout();
  vi.restoreAllMocks();
});

describe("RF01 cliente HTTP", () => {
  it("agrega el Bearer solo si hay sesión", async () => {
    await api.get("api/properties/");
    expect(AxiosHeaders.from(lastRequest!.headers).get("Authorization")).toBeUndefined();
    useAuthStore.getState().setSession("tok-123", user, false);
    await api.get("api/properties/");
    expect(AxiosHeaders.from(lastRequest!.headers).get("Authorization")).toBe("Bearer tok-123");
  });

  it("DEF-25 un 401 con sesión la cierra y lleva al ingreso avisando que expiró, con la página para volver", async () => {
    useAuthStore.getState().setSession("tok-123", user, false);
    reply = { status: 401, data: { detail: "Token inválido." } };
    await expect(api.get("api/properties/")).rejects.toBeInstanceOf(AxiosError);
    expect(useAuthStore.getState().token).toBeNull();
    expect(location.href).toBe("/login?motivo=expirada&volver=%2Fdashboard%2Farriendos%3Ffiltro%3Datrasados");
  });

  it("un 401 sin sesión lleva al ingreso sin aviso, y en el ingreso no redirige", async () => {
    reply = { status: 401 };
    await expect(api.get("api/properties/")).rejects.toBeTruthy();
    expect(location.href).toBe("/login?volver=%2Fdashboard%2Farriendos%3Ffiltro%3Datrasados");
    location.pathname = "/login";
    location.href = "";
    await expect(api.get("api/properties/")).rejects.toBeTruthy();
    expect(location.href).toBe("");
  });

  it("un 401 del propio ingreso (clave incorrecta) no cierra nada", async () => {
    useAuthStore.getState().setSession("tok-123", user, false);
    reply = { status: 401, data: { detail: "Correo o contraseña incorrectos." } };
    await expect(api.post("api/auth/login/", {})).rejects.toBeTruthy();
    expect(useAuthStore.getState().token).toBe("tok-123");
    expect(location.href).toBe("");
  });

  it("una corredora cancelada cierra la sesión y lo explica en el ingreso", async () => {
    useAuthStore.getState().setSession("tok-123", user, false);
    reply = { status: 403, data: { detail: "Cancelada.", code: "organization_cancelled" } };
    await expect(api.get("api/properties/")).rejects.toBeTruthy();
    expect(useAuthStore.getState().token).toBeNull();
    expect(location.href).toBe("/login?motivo=cancelada");
  });

  it.each([
    [403, { code: "plan_limit", detail: "Límite." }],
    [403, { code: "organization_suspended", detail: "Solo lectura." }],
    [400, { rut: ["RUT inválido."] }],
    [404, { detail: "No encontrado." }],
    [500, "<html>"],
  ])("un %i (%j) se rechaza sin tocar la sesión", async (status, data) => {
    useAuthStore.getState().setSession("tok-123", user, false);
    reply = { status, data };
    await expect(api.get("api/properties/")).rejects.toBeTruthy();
    expect(useAuthStore.getState().token).toBe("tok-123");
    expect(location.href).toBe("");
  });
});

describe("RF01 apiStatus (indicador del servidor en el ingreso)", () => {
  it.each([
    [{ status: 200 }, true],
    [{ status: 401 }, true],
    [{ status: 403 }, true],
    [{ status: 500 }, false],
    [{ status: 502 }, false],
    ["network", false],
  ] as [Reply, boolean][])("%j → %s", async (response, expected) => {
    reply = response;
    expect(await apiStatus()).toBe(expected);
    expect(lastRequest?.timeout).toBe(4000);
  });
});
