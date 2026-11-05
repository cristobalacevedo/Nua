import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect, vi, beforeEach } from "vitest";
import Dashboard from "./Dashboard";

// Las estadísticas fallan: el Dashboard debe mostrar su estado de error.
vi.mock("@tanstack/react-query", () => ({
  useQuery: vi.fn(() => ({ data: undefined, isLoading: false, error: new Error("401") })),
}));

vi.mock("../utils/api", () => ({ api: { get: vi.fn() } }));

const uiState = { showCollectionAlert: true };
vi.mock("../store/useUIStore", () => ({
  useUIStore: vi.fn((selector?: (s: typeof uiState) => unknown) => (selector ? selector(uiState) : uiState)),
}));

const logout = vi.fn();
vi.mock("../store/useAuthStore", () => ({
  useAuthStore: Object.assign(vi.fn(), { getState: () => ({ logout }) }),
}));

describe("Dashboard (estado de error)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("el botón de cerrar sesión funciona cuando fallan las estadísticas", async () => {
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(screen.getByText(/No se pudieron sincronizar las estadísticas/)).toBeInTheDocument();
    // Antes lanzaba "ReferenceError: useAuthStore is not defined" (faltaba el import).
    await userEvent.click(screen.getByRole("button", { name: /Cerrar Sesión e Iniciar Nuevamente/ }));
    expect(logout).toHaveBeenCalledTimes(1);
  });
});
