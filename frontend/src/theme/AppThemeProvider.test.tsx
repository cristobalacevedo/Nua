import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { AppThemeProvider, THEME_STORAGE_KEY, readStoredPreference, resolveMode, useAppTheme } from "./AppThemeProvider";

// jsdom no implementa matchMedia: se simula con un valor controlable y sus oyentes.
let systemDark = false;
const listeners = new Set<(e: { matches: boolean }) => void>();
const setSystemDark = (value: boolean) => {
  systemDark = value;
  listeners.forEach((fn) => fn({ matches: value }));
};

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove("dark");
  listeners.clear();
  systemDark = false;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() { return systemDark; },
    media: query,
    addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: (e: { matches: boolean }) => void) => listeners.delete(fn),
  }));
});

const Sonda = () => {
  const { mode, preference, setPreference, toggleTheme } = useAppTheme();
  return (
    <div>
      <span data-testid="estado">{`${preference}:${mode}`}</span>
      <button onClick={toggleTheme}>alternar</button>
      <button onClick={() => setPreference("system")}>sistema</button>
    </div>
  );
};
const estado = () => screen.getByTestId("estado").textContent;

describe("RNF07 resolveMode", () => {
  it("con 'system' sigue al sistema operativo y con un tema fijo lo respeta", () => {
    expect(resolveMode("system", true)).toBe("dark");
    expect(resolveMode("system", false)).toBe("light");
    expect(resolveMode("light", true)).toBe("light");
    expect(resolveMode("dark", false)).toBe("dark");
  });
});

describe("RNF07 readStoredPreference", () => {
  it("sin valor guardado (o con uno desconocido) la preferencia es 'system'", () => {
    expect(readStoredPreference()).toBe("system");
    localStorage.setItem(THEME_STORAGE_KEY, "sepia");
    expect(readStoredPreference()).toBe("system");
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    expect(readStoredPreference()).toBe("dark");
  });
});

describe("RNF07 AppThemeProvider", () => {
  it("por defecto sigue al sistema y reacciona cuando el sistema cambia", () => {
    render(<AppThemeProvider><Sonda /></AppThemeProvider>);
    expect(estado()).toBe("system:light");
    act(() => setSystemDark(true));
    expect(estado()).toBe("system:dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("alternar fija el tema contrario al que se ve y lo guarda", () => {
    setSystemDark(true);
    render(<AppThemeProvider><Sonda /></AppThemeProvider>);
    act(() => screen.getByText("alternar").click());
    expect(estado()).toBe("light:light");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("volver a 'system' borra el valor guardado", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    render(<AppThemeProvider><Sonda /></AppThemeProvider>);
    expect(estado()).toBe("dark:dark");
    act(() => screen.getByText("sistema").click());
    expect(estado()).toBe("system:light");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });
});
