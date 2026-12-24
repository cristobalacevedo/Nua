import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { AxiosError, AxiosHeaders, type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import { api, apiStatus, renewSession } from "./api";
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

describe("DEF-20 RF01 la sesión se renueva sola", () => {
  /** La API de verdad: el access "viejo" da 401, renovar entrega otro par y lo demás responde bien. */
  const server = (refreshStatus = 200) => {
    const seen: string[] = [];
    api.defaults.adapter = async (config) => {
      const sent = String(AxiosHeaders.from(config.headers).get("Authorization") ?? "");
      seen.push(`${config.url} ${sent}`);
      const isRefresh = config.url === "api/auth/refresh/";
      const status = isRefresh ? refreshStatus : sent === "Bearer viejo" ? 401 : 200;
      const data = isRefresh ? { access: "nuevo", refresh: "r2" } : { ok: true };
      const response = { data, status, statusText: "", headers: {}, config, request: {} };
      if (status === 599) throw new AxiosError("Network Error", "ERR_NETWORK", config);
      if (status >= 400) throw new AxiosError("Error", "ERR_BAD_RESPONSE", config, {}, response);
      return response;
    };
    return seen;
  };

  it("con el access vencido renueva una sola vez, repite las peticiones y sigue en la página", async () => {
    useAuthStore.getState().setSession("viejo", user, false, "r1");
    const seen = server();
    const replies = await Promise.all([api.get("api/rentals/"), api.get("api/people/"), api.post("api/x/", { a: 1 })]);
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(seen.filter((s) => s.startsWith("api/auth/refresh/"))).toHaveLength(1);
    expect(useAuthStore.getState()).toMatchObject({ token: "nuevo", refresh: "r2" });
    expect(location.href).toBe("");
  });

  it("si ya no se puede renovar, cierra la sesión y vuelve al ingreso", async () => {
    useAuthStore.getState().setSession("viejo", user, false, "r1");
    server(401);
    await expect(api.get("api/rentals/")).rejects.toBeTruthy();
    expect(useAuthStore.getState().refresh).toBeNull();
    expect(location.href).toContain("/login?motivo=expirada");
  });

  it("si se corta la conexión al renovar, la sesión no se pierde", async () => {
    useAuthStore.getState().setSession("viejo", user, false, "r1");
    server(599);
    await expect(api.get("api/rentals/")).rejects.toBeTruthy();
    expect(useAuthStore.getState()).toMatchObject({ token: "viejo", refresh: "r1" });
    expect(location.href).toBe("");
  });

  it("una petición que llega tarde con el access anterior usa el que ya está, sin renovar otra vez", async () => {
    useAuthStore.getState().setSession("viejo", user, false, "r1");
    const seen = server();
    await api.get("api/rentals/");
    await expect(renewSession("viejo")).resolves.toBe("nuevo");
    expect(seen.filter((s) => s.startsWith("api/auth/refresh/"))).toHaveLength(1);
  });

  it("si la sesión se cierra mientras se renueva, no se vuelve a abrir", async () => {
    useAuthStore.getState().setSession("viejo", user, false, "r1");
    const seen = server();
    const renewal = renewSession("viejo");
    useAuthStore.getState().logout();
    await expect(renewal).resolves.toBeNull();
    expect(useAuthStore.getState().token).toBeNull();
    expect(seen).toHaveLength(1);
  });

  it("entre pestañas se turnan con un Web Lock", async () => {
    const request = vi.fn((_name: string, task: () => Promise<unknown>) => task());
    vi.stubGlobal("navigator", { locks: { request } });
    useAuthStore.getState().setSession("viejo", user, false, "r1");
    server();
    await expect(renewSession("viejo")).resolves.toBe("nuevo");
    expect(request).toHaveBeenCalledWith("nua-sesion", expect.any(Function));
    vi.unstubAllGlobals();
  });

  it("con «Recordar», toma los tokens que ya renovó otra pestaña de la misma cuenta", async () => {
    useAuthStore.getState().setSession("viejo", user, true, "r1");
    const seen = server();
    const store = (id: string) =>
      localStorage.setItem(
        "auth-storage",
        JSON.stringify({ state: { token: "otra", refresh: "r9", user: { ...user, id }, rememberMe: true } }),
      );
    store("u1");
    await api.get("api/rentals/");
    expect(seen).toEqual(["api/rentals/ Bearer viejo", "api/rentals/ Bearer otra"]);
    expect(useAuthStore.getState().refresh).toBe("r9");
    // Otra cuenta en la otra pestaña: no se cambia de persona, se renueva la propia.
    useAuthStore.getState().setSession("viejo", user, true, "r1");
    store("u2");
    await api.get("api/rentals/");
    expect(useAuthStore.getState()).toMatchObject({ token: "nuevo", user });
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
