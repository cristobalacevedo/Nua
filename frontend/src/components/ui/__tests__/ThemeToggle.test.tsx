import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AppThemeProvider } from "../../../theme/AppThemeProvider";
import { ThemeToggle } from "../ThemeToggle";

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove("dark");
  // jsdom no implementa matchMedia: el sistema operativo está en claro.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

describe("RNF07 ThemeToggle", () => {
  it("es un ícono sin texto: la luna lleva al tema oscuro y el sol de vuelta al claro", async () => {
    render(
      <AppThemeProvider>
        <ThemeToggle />
      </AppThemeProvider>,
    );
    const toOscuro = screen.getByRole("button", { name: "Cambiar a tema oscuro" });
    expect(toOscuro).toHaveTextContent("");
    expect(toOscuro).toHaveAttribute("title", "Cambiar a tema oscuro");
    expect(toOscuro.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByText(/^(Claro|Oscuro)$/)).not.toBeInTheDocument();

    await userEvent.click(toOscuro);
    expect(document.documentElement).toHaveClass("dark");
    await userEvent.click(screen.getByRole("button", { name: "Cambiar a tema claro" }));
    expect(document.documentElement).not.toHaveClass("dark");
  });
});
