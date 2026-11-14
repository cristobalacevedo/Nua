/**
 * Cliente de la API de la consola (api/backoffice/). Instancia propia de axios (plan, 4.12):
 * - agrega el token de la consola y cuenta cada petición como actividad;
 * - ante un 401 renueva el token una sola vez (con una única renovación en curso para todas las
 *   peticiones que fallen a la vez) y reintenta; si la renovación falla, cierra la sesión y va a
 *   /login?motivo=expirada.
 */
import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { useConsoleSession } from "./session";

const base = (import.meta.env.VITE_API_URL as string | undefined) ?? "/";

export const consoleApi = axios.create({ baseURL: `${base.replace(/\/?$/, "/")}api/backoffice/` });

const PUBLIC = /^auth\/(login|mfa|refresh|logout|activate)/;

consoleApi.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const { access, touch } = useConsoleSession.getState();
  if (access && !PUBLIC.test(config.url ?? "")) config.headers.Authorization = `Bearer ${access}`;
  touch();
  return config;
});

let refreshing: Promise<string | null> | null = null;

/** Renueva el par de tokens (el refresh rota); null si ya no sirve. */
export function refreshSession(): Promise<string | null> {
  if (!refreshing) {
    const { refresh, setTokens, clear } = useConsoleSession.getState();
    refreshing = (
      refresh
        ? consoleApi
            .post<{ access: string; refresh: string }>("auth/refresh/", { refresh })
            .then(({ data }) => {
              setTokens(data);
              return data.access;
            })
            .catch(() => {
              clear();
              return null;
            })
        : Promise.resolve(null)
    ).finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

/** Cierra la sesión: deja el refresh en la lista negra (si se puede) y borra los tokens. */
export async function signOut() {
  const { refresh, clear } = useConsoleSession.getState();
  clear();
  if (refresh) await consoleApi.post("auth/logout/", { refresh }).catch(() => undefined);
}

export const goToLogin = (reason: "expirada" | "inactividad") => {
  if (window.location.pathname !== "/login") window.location.assign(`/login?motivo=${reason}`);
};

consoleApi.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    if (error.response?.status !== 401 || !config || PUBLIC.test(config.url ?? "")) throw error;
    if (!config._retried) {
      config._retried = true;
      const access = await refreshSession();
      if (access) {
        config.headers.Authorization = `Bearer ${access}`;
        return consoleApi(config);
      }
    }
    useConsoleSession.getState().clear();
    goToLogin("expirada");
    throw error;
  },
);
