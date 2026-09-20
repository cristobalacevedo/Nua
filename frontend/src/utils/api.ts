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

// Función para verificar si la API responde
const apiStatus = async (): Promise<boolean> => {
  try {
    const res = await api.get("api/users/");
    return res.status === 200;
  } catch (error: any) {
    if (error.response && [401, 403].includes(error.response.status)) {
      // API is available, but user is unauthorized (expected if not logged in)
      return true;
    }
    console.error("Error checking API status:", error);
    return false;
  }
};
export { api, apiStatus };