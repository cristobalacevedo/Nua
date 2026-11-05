import React, { createContext, useContext, useState, useMemo, ReactNode, useEffect } from "react";
import { ThemeProvider, createTheme, CssBaseline } from "@mui/material";

interface ThemeContextType {
  mode: "light" | "dark";
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType>({
  mode: "light",
  toggleTheme: () => {},
});

export const useAppTheme = () => useContext(ThemeContext);

export const AppThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<"light" | "dark">(() => {
    return (localStorage.getItem("themeMode") as "light" | "dark") || "light";
  });

  const toggleTheme = () => {
    setMode((prev) => {
      const newMode = prev === "light" ? "dark" : "light";
      localStorage.setItem("themeMode", newMode);
      return newMode;
    });
  };

  useEffect(() => {
    if (mode === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, [mode]);

  const theme = useMemo(
    () =>
      createTheme({
        palette: {
          mode,
          primary: {
            main: mode === "light" ? "#2563eb" : "#3b82f6",
            light: mode === "light" ? "#60a5fa" : "#93c5fd",
            dark: mode === "light" ? "#1d4ed8" : "#1e40af",
            contrastText: "#ffffff",
          },
          secondary: {
            main: mode === "light" ? "#6366f1" : "#818cf8",
          },
          background: {
            default: mode === "light" ? "#f8fafc" : "#0b0f19",
            paper: mode === "light" ? "#ffffff" : "#111827",
          },
          text: {
            primary: mode === "light" ? "#0f172a" : "#f8fafc",
            secondary: mode === "light" ? "#64748b" : "#94a3b8",
          },
          divider: mode === "light" ? "#e2e8f0" : "rgba(255, 255, 255, 0.08)",
        },
        typography: {
          fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          button: {
            textTransform: 'none',
            fontWeight: 600,
          },
        },
        shape: {
          borderRadius: 10,
        },
        components: {
          MuiAppBar: {
            defaultProps: {
              elevation: 0,
              square: true,
            },
            styleOverrides: {
              root: {
                borderRadius: 0,
                boxShadow: "none",
                backgroundColor: mode === "light" ? "#ffffff" : "#0f172a",
                color: mode === "light" ? "#0f172a" : "#f8fafc",
                borderBottom: `1px solid ${mode === "light" ? "#e2e8f0" : "rgba(255, 255, 255, 0.08)"}`,
              },
            },
          },
          MuiPaper: {
            styleOverrides: {
              root: {
                backgroundImage: "none",
              },
              rounded: {
                borderRadius: 12,
              },
            },
          },
          MuiCard: {
            styleOverrides: {
              root: {
                borderRadius: 14,
                border: `1px solid ${mode === "light" ? "#e2e8f0" : "rgba(255, 255, 255, 0.08)"}`,
                boxShadow: mode === "light" ? "0 1px 3px 0 rgba(0, 0, 0, 0.04)" : "none",
              },
            },
          },
          MuiButton: {
            styleOverrides: {
              root: {
                textTransform: "none",
                borderRadius: 8,
                fontWeight: 600,
                boxShadow: "none",
                "&:hover": {
                  boxShadow: "none",
                },
              },
            },
          },
          MuiDrawer: {
            styleOverrides: {
              paper: {
                backgroundColor: mode === "light" ? "#ffffff" : "#0f172a",
                borderRight: `1px solid ${mode === "light" ? "#e2e8f0" : "rgba(255, 255, 255, 0.08)"}`,
              },
            },
          },
        },
      }),
    [mode]
  );

  return (
    <ThemeContext.Provider value={{ mode, toggleTheme }}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </ThemeProvider>
    </ThemeContext.Provider>
  );
};
