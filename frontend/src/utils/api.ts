import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from "axios";
import { useAuthStore } from "../store/useAuthStore";
import { loginPath } from "./returnTo";

// Interfaces
export interface ApiStatusResponse {
  status: string;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

// Crear instancia de axios tipada
const api: AxiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_URL as string, // From .env file
});

// Interceptor tipado para requests
api.interceptors.request.use((config: InternalAxiosRequestConfig): InternalAxiosRequestConfig => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// --- La sesión se renueva sola (DEF-20) ---------------------------------------------------------------
// El access dura 15 minutos y el refresh se cambia en cada uso, así que dos renovaciones a la vez con el
// mismo refresh cerrarían la sesión: en la pestaña hay una sola en curso, y entre pestañas con «Recordar»
// (comparten localStorage) se turnan con un Web Lock y la segunda toma los tokens que dejó la primera.

let renewing: Promise<string | null> | null = null;

const exclusively = <T,>(task: () => Promise<T>): Promise<T> =>
  typeof navigator !== "undefined" && navigator.locks ? navigator.locks.request("nua-sesion", task) : task();

/** Los tokens que otra pestaña ya renovó para esta misma cuenta, si los hay. */
function renewedElsewhere(failed: string) {
  const { rememberMe, user } = useAuthStore.getState();
  if (!rememberMe) return null;
  try {
    const stored = JSON.parse(localStorage.getItem("auth-storage") ?? "null")?.state;
    return stored?.token && stored.token !== failed && stored.user?.id === user?.id
      ? { access: stored.token as string, refresh: (stored.refresh as string | undefined) ?? null }
      : null;
  } catch {
    return null;
  }
}

/** Un access nuevo; null si la sesión ya terminó. Sin conexión lanza el error: la sesión no se pierde. */
export function renewSession(failed: string): Promise<string | null> {
  renewing ??= exclusively(async () => {
    const { token, setTokens } = useAuthStore.getState();
    if (token && token !== failed) return token; // ya se renovó mientras esta petición iba en camino
    const elsewhere = renewedElsewhere(failed);
    if (elsewhere) {
      setTokens(elsewhere);
      return elsewhere.access;
    }
    const { refresh } = useAuthStore.getState();
    if (!refresh) return null;
    try {
      const { data } = await api.post<{ access: string; refresh: string }>("api/auth/refresh/", { refresh });
      // Si entretanto se cerró la sesión, no se vuelve a abrir.
      if (useAuthStore.getState().refresh !== refresh) return null;
      setTokens(data);
      return data.access;
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      if (status === 401 || status === 400) return null;
      throw error;
    }
  }).finally(() => {
    renewing = null;
  });
  return renewing;
}

// Interceptor para respuestas: ante un 401 se renueva la sesión y se repite la petición una vez; si ya no se
// puede, se cierra la sesión y se vuelve al login. Si había sesión, se avisa con ?motivo=expirada para que el
// login muestre "Tu sesión expiró".
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<{ code?: string }>) => {
    // Corredora cancelada (plan de la consola, 4.6): la sesión ya no sirve; el login explica por qué.
    // Adónde ir se decide antes de cerrar la sesión: al cerrarla, la ruta privada se vuelve a dibujar (a veces en
    // el mismo instante) y navega a /login, y después ya no se sabría en qué página se estaba (DEF-25).
    const onLogin = window.location.pathname === "/login";
    if (error.response?.status === 403 && error.response.data?.code === "organization_cancelled") {
      useAuthStore.getState().logout();
      if (!onLogin) window.location.href = "/login?motivo=cancelada";
      return Promise.reject(error);
    }
    const config = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    if (error.response?.status === 401 && !config?.url?.includes("api/auth/")) {
      const sent = String(config?.headers?.Authorization ?? "").replace("Bearer ", "");
      if (config && sent && !config._retried) {
        config._retried = true;
        const access = await renewSession(sent);
        if (access) return api(config); // el interceptor de la petición pone el token nuevo
      }
      const hadSession = Boolean(useAuthStore.getState().token);
      // Con ?volver= el ingreso lleva de vuelta a la página (DEF-25).
      const destination = loginPath(hadSession ? "expirada" : null, window.location);
      useAuthStore.getState().logout();
      if (!onLogin) window.location.href = destination;
    }
    return Promise.reject(error);
  }
);

// Función para verificar si la API responde usando el endpoint público de salud. Con plazo: si el
// servidor acepta la conexión y no contesta, el login no se queda en "Revisando el servidor…".
// Sin console.error: el login la repite mientras no hay conexión y el navegador ya registra el fallo.
const HEALTH_TIMEOUT_MS = 4000;

const apiStatus = async (): Promise<boolean> => {
  try {
    const res = await api.get("api/health/", { timeout: HEALTH_TIMEOUT_MS });
    return res.status === 200;
  } catch (error) {
    return axios.isAxiosError(error) && [401, 403].includes(error.response?.status ?? 0);
  }
};

export { api, apiStatus };
