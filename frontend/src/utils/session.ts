import { useAuthStore } from "../store/useAuthStore";
import { api } from "./api";

/** Cierra la sesión aquí y en el servidor: el refresh queda anulado (si no hay conexión, vence solo). */
export async function signOut(): Promise<void> {
  const { refresh, logout } = useAuthStore.getState();
  logout();
  if (!refresh) return;
  try {
    await api.post("api/auth/logout/", { refresh });
  } catch {
    // La sesión de este equipo ya se cerró: no hay nada que avisar.
  }
}
