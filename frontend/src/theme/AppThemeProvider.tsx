import React, { createContext, useCallback, useContext, useEffect, useState, ReactNode } from "react";

type ThemeMode = "light" | "dark";

interface ThemeContextType {
  mode: ThemeMode;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType>({
  mode: "light",
  toggleTheme: () => {},
});

export const useAppTheme = () => useContext(ThemeContext);

const readStoredMode = (): ThemeMode => {
  try {
    return localStorage.getItem("themeMode") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
};

/**
 * Modo claro/oscuro con Tailwind (`darkMode: "class"`): agrega o quita la clase `dark` en `<html>`
 * y recuerda la preferencia en localStorage. `index.html` aplica la clase antes del primer render.
 */
export const AppThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<ThemeMode>(readStoredMode);

  const toggleTheme = useCallback(() => {
    setMode((prev) => {
      const next = prev === "light" ? "dark" : "light";
      try {
        localStorage.setItem("themeMode", next);
      } catch {
        /* almacenamiento no disponible: el modo dura solo esta sesión */
      }
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", mode === "dark");
  }, [mode]);

  return <ThemeContext.Provider value={{ mode, toggleTheme }}>{children}</ThemeContext.Provider>;
};
