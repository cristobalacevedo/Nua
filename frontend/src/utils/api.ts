import axios, { AxiosInstance, AxiosRequestConfig, InternalAxiosRequestConfig } from "axios";
import { useAuthStore } from "../store/useAuthStore";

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

// Interceptor para respuestas: si el token expira o es rechazado (401), cerrar la sesión y volver al
// login. Si había sesión, se avisa con ?motivo=expirada para que el login muestre "Tu sesión expiró".
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Corredora cancelada (plan de la consola, 4.6): la sesión ya no sirve; el login explica por qué.
    if (error.response?.status === 403 && error.response.data?.code === "organization_cancelled") {
      useAuthStore.getState().logout();
      if (window.location.pathname !== "/login") window.location.href = "/login?motivo=cancelada";
      return Promise.reject(error);
    }
    if (error.response && error.response.status === 401) {
      const isAuthUrl = error.config?.url?.includes("api/auth/");
      if (!isAuthUrl) {
        const hadSession = Boolean(useAuthStore.getState().token);
        useAuthStore.getState().logout();
        if (window.location.pathname !== "/login") {
          window.location.href = hadSession ? "/login?motivo=expirada" : "/login";
        }
      }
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
  } catch (error: any) {
    return Boolean(error.response && [401, 403].includes(error.response.status));
  }
};

export { api, apiStatus };
