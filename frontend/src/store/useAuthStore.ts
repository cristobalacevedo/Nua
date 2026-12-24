import { create } from 'zustand';
import { persist, createJSONStorage, StateStorage } from 'zustand/middleware';

export interface User {
  /** Identificador público de la cuenta (UUID). */
  id: string;
  username: string;
  email: string;
  firstname?: string;
  lastname?: string;
  role?: string;
  /** Zona horaria IANA elegida por el usuario (p. ej. "America/Santiago"). */
  timezone?: string;
}

export interface AuthState {
  /** Access token (15 minutos): va en cada petición. */
  token: string | null;
  /** Con él se renueva el access; cambia en cada uso (utils/api.ts). */
  refresh: string | null;
  user: User | null;
  rememberMe: boolean;
  setTokens: (tokens: { access: string; refresh: string | null }) => void;
  setUser: (user: User | null) => void;
  setRememberMe: (rememberMe: boolean) => void;
  setSession: (token: string, user: User, rememberMe?: boolean, refresh?: string | null) => void;
  logout: () => void;
  isAuthenticated: () => boolean;
}

// Storage híbrido: si rememberMe es true guarda en localStorage; si no, en sessionStorage
const hybridStorage: StateStorage = {
  getItem: (name: string): string | null => {
    // Si existe en localStorage (recordar sesión activo), se prioriza
    const local = localStorage.getItem(name);
    if (local) return local;
    // Si no, se revisa sessionStorage (sesión temporal de pestaña)
    return sessionStorage.getItem(name);
  },
  setItem: (name: string, value: string): void => {
    try {
      const parsed = JSON.parse(value);
      if (parsed?.state?.rememberMe) {
        localStorage.setItem(name, value);
        sessionStorage.removeItem(name);
        if (parsed.state.token) {
          localStorage.setItem('token', parsed.state.token);
          sessionStorage.removeItem('token');
        }
      } else {
        sessionStorage.setItem(name, value);
        localStorage.removeItem(name);
        if (parsed?.state?.token) {
          sessionStorage.setItem('token', parsed.state.token);
          localStorage.removeItem('token');
        }
      }
    } catch {
      localStorage.setItem(name, value);
    }
  },
  removeItem: (name: string): void => {
    localStorage.removeItem(name);
    sessionStorage.removeItem(name);
    localStorage.removeItem('token');
    sessionStorage.removeItem('token');
  },
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      refresh: null,
      user: null,
      rememberMe: false,
      setTokens: ({ access, refresh }) => set({ token: access, refresh }),
      setUser: (user) => set({ user }),
      setRememberMe: (rememberMe) => set({ rememberMe }),
      setSession: (token, user, rememberMe = false, refresh = null) => {
        set({ token, refresh, user, rememberMe });
      },
      logout: () => {
        set({ token: null, refresh: null, user: null, rememberMe: false });
        sessionStorage.removeItem('auth-storage');
        localStorage.removeItem('auth-storage');
        sessionStorage.removeItem('token');
        localStorage.removeItem('token');
      },
      isAuthenticated: () => !!get().token,
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => hybridStorage),
    }
  )
);
