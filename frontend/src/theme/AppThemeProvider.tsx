import React, { createContext, useCallback, useContext, useEffect, useState, ReactNode } from "react";

/** Tema aplicado en pantalla. */
export type ThemeMode = "light" | "dark";
/** Lo que eligió la persona: "system" sigue al sistema operativo. */
export type ThemePreference = "system" | ThemeMode;

interface ThemeContextType {
  /** Tema aplicado ahora (con "system" depende del sistema operativo). */
  mode: ThemeMode;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  /** Cambia al tema contrario del que se ve y lo deja fijo (deja de seguir al sistema). */
  toggleTheme: () => void;
}

export const THEME_STORAGE_KEY = "themeMode";
const DARK_QUERY = "(prefers-color-scheme: dark)";

const ThemeContext = createContext<ThemeContextType>({
  mode: "light",
  preference: "system",
  setPreference: () => {},
  toggleTheme: () => {},
});

export const useAppTheme = () => useContext(ThemeContext);

export const readStoredPreference = (): ThemePreference => {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "dark" || stored === "light" ? stored : "system";
  } catch {
    return "system";
  }
};

const systemPrefersDark = (): boolean => {
  try {
    return window.matchMedia(DARK_QUERY).matches;
  } catch {
    return false;
  }
};

export const resolveMode = (preference: ThemePreference, prefersDark: boolean): ThemeMode =>
  preference === "system" ? (prefersDark ? "dark" : "light") : preference;

/**
 * Tema claro, oscuro o "sistema" con Tailwind (`darkMode: "class"`): agrega o quita la clase `dark`
 * en `<html>`, y los tokens del "Libro" en src/index.css cambian con ella. La preferencia se guarda
 * en localStorage ("system" se guarda como ausencia de valor) y `index.html` la aplica antes del
 * primer render para evitar el destello.
 */
export const AppThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStoredPreference);
  const [prefersDark, setPrefersDark] = useState<boolean>(systemPrefersDark);
  const mode = resolveMode(preference, prefersDark);

  // Con "system", seguir los cambios del sistema operativo mientras la app está abierta.
  useEffect(() => {
    let media: MediaQueryList;
    try {
      media = window.matchMedia(DARK_QUERY);
    } catch {
      return undefined;
    }
    const onChange = (e: MediaQueryListEvent) => setPrefersDark(e.matches);
    media.addEventListener?.("change", onChange);
    return () => media.removeEventListener?.("change", onChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", mode === "dark");
  }, [mode]);

  const setPreference = useCallback((next: ThemePreference) => {
    try {
      if (next === "system") localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* almacenamiento no disponible: la preferencia dura solo esta sesión */
    }
    setPreferenceState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setPreference(mode === "dark" ? "light" : "dark");
  }, [mode, setPreference]);

  return (
    <ThemeContext.Provider value={{ mode, preference, setPreference, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
