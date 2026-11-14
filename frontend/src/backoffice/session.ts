/**
 * Sesión de la consola (plan, sección 4.12): en sessionStorage (se borra al cerrar la pestaña, sin
 * "recordarme") y separada de la app de la corredora (otro origen). Se cierra tras 15 minutos sin
 * actividad: clics, teclas o peticiones a la API.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export const IDLE_LIMIT_MS = 15 * 60 * 1000;

interface ConsoleSession {
  access: string | null;
  refresh: string | null;
  lastActivity: number;
  setTokens: (tokens: { access: string; refresh: string }) => void;
  touch: (now?: number) => void;
  clear: () => void;
}

export const useConsoleSession = create<ConsoleSession>()(
  persist(
    (set) => ({
      access: null,
      refresh: null,
      lastActivity: Date.now(),
      setTokens: ({ access, refresh }) => set({ access, refresh, lastActivity: Date.now() }),
      touch: (now = Date.now()) => set({ lastActivity: now }),
      clear: () => set({ access: null, refresh: null }),
    }),
    { name: "nua-consola-sesion", storage: createJSONStorage(() => sessionStorage) },
  ),
);

/** Si la sesión lleva más de 15 minutos sin actividad. */
export const isIdle = (lastActivity: number, now = Date.now()) => now - lastActivity >= IDLE_LIMIT_MS;
