import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { useQuery } from "@tanstack/react-query";
import Dashboard from "./Dashboard";

vi.mock("@tanstack/react-query", () => ({ useQuery: vi.fn() }));

vi.mock("../utils/api", () => ({ api: { get: vi.fn() } }));

const uiState = { showCollectionAlert: true };
vi.mock("../store/useUIStore", () => ({
  useUIStore: vi.fn((selector?: (s: typeof uiState) => unknown) => (selector ? selector(uiState) : uiState)),
}));

const logout = vi.fn();
vi.mock("../store/useAuthStore", () => ({
  useAuthStore: Object.assign(vi.fn(), { getState: () => ({ logout }) }),
}));

const mockedUseQuery = vi.mocked(useQuery);

const renderDashboard = () =>
  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  );

// Respuesta de api/dashboard-stats/ tal como la entrega el backend.
const stats = {
  kpis: {
    total_properties: 2, occupancy_rate: 50, total_tenants: 1, monthly_collection_rate: 16.7,
    total_collected: 100000, total_expected: 600000, cash_received: 500000, uf_value: 0,
  },
  cashflow_chart: [
    { period: "2026-06", month: "Jun", expected: 0, collected: 0 },
    { period: "2026-11", month: "Nov", expected: 600000, collected: 500000 },
  ],
  occupancy_chart: [{ name: "Arrendadas", value: 1 }, { name: "Disponibles", value: 1 }],
  payment_status_chart: [
    { name: "Pagados", value: 1, amount: 100000 },
    { name: "Pendientes", value: 1, amount: 300000 },
    { name: "Vencidos", value: 1, amount: 200000 },
  ],
  collection_alert: {
    type: "warning", title: "Recordatorio de Cobranza", count: 1, amount: 200000,
    message: "Existen 1 cuota vencida.", next_due_date: "10/11/2026", has_issues: true,
  },
  today: "2026-11-15",
  timezone: "America/Santiago",
};

describe("Dashboard", () => {
  beforeEach(() => vi.clearAllMocks());

  it("el botón de cerrar sesión funciona cuando fallan las estadísticas", async () => {
    mockedUseQuery.mockReturnValue({ data: undefined, isLoading: false, error: new Error("401") } as any);
    renderDashboard();

    expect(screen.getByText(/No se pudieron sincronizar las estadísticas/)).toBeInTheDocument();
    // Antes lanzaba "ReferenceError: useAuthStore is not defined" (faltaba el import).
    await userEvent.click(screen.getByRole("button", { name: /Cerrar Sesión e Iniciar Nuevamente/ }));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("muestra el monto de cada estado de cuota y la fecha y zona horaria de los datos", () => {
    mockedUseQuery.mockImplementation(((options: { queryKey: string[] }) =>
      options.queryKey[0] === "dashboard-stats-v2"
        ? { data: stats, isLoading: false, error: null }
        : { data: [], isLoading: false, error: null }) as any);
    renderDashboard();

    expect(screen.getByText(/Datos al 15-11-2026 · zona horaria America\/Santiago/)).toBeInTheDocument();
    // Antes: pendientes siempre "$0" y vencidas con el total esperado del mes.
    expect(screen.getByText("1 Pagadas").parentElement).toHaveTextContent("($100.000)");
    expect(screen.getByText("1 Pendientes").parentElement).toHaveTextContent("($300.000)");
    expect(screen.getByText("1 Vencidas").parentElement).toHaveTextContent("($200.000)");
    // El cumplimiento se calcula por monto y coincide con la tasa de la tarjeta (100.000 / 600.000).
    expect(screen.getByText(/16\.7% de cumplimiento/)).toBeInTheDocument();
    // La leyenda del flujo de caja usa lo cobrado en el mes (incluye cuotas atrasadas).
    expect(screen.getByText(/Recaudado Efectivo \(\$500\.000\)/)).toBeInTheDocument();
  });
});
