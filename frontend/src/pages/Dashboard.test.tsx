import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, it, expect, vi, beforeEach } from "vitest";
import Dashboard from "./Dashboard";
import { useDashboard } from "../hooks/useDashboard";
import { useRental } from "../hooks/useRental";
import { useMe } from "../hooks/useMe";
import { useAgents } from "../hooks/useUsers";
import { makeOrganizationSummary, makeProfile, makeRental, uid } from "../test/fixtures";
import type { DashboardStats } from "../types/api";

vi.mock("../hooks/useDashboard", () => ({ useDashboard: vi.fn() }));
vi.mock("../hooks/useMe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hooks/useMe")>()),
  useMe: vi.fn(() => ({ data: undefined })),
  useCanWrite: vi.fn(() => ({ canWrite: true, reason: null })),
  useHasRisk: vi.fn(() => true),
}));
vi.mock("../hooks/useUsers", () => ({ useAgents: vi.fn(() => ({ data: [], isLoading: false })) }));
vi.mock("../hooks/useRisk", () => ({ useRiskAssessments: () => ({ data: [], isLoading: false, isSuccess: true }) }));
vi.mock("../hooks/useRental", () => ({
  useRentalHistory: () => ({ data: [], isLoading: false, isError: false }),
  useRental: vi.fn(),
  useRentalActions: () => ({ setActive: { isPending: false }, remove: { isPending: false } }),
}));

const uiState = { showCollectionAlert: true };
vi.mock("../store/useUIStore", () => ({
  useUIStore: vi.fn((selector?: (s: typeof uiState) => unknown) => (selector ? selector(uiState) : uiState)),
}));

const place = (id: number, address: string, unit = "", town = "Ñuñoa") => ({ id: uid(id), address, unit, town });
const person = (id: number, full_name: string) => ({ id: uid(id), full_name });

// Respuesta de api/dashboard-stats/ (B2) con "hoy" = domingo 8 de noviembre de 2026.
const stats: DashboardStats = {
  kpis: {
    total_properties: 24,
    rented_properties: 21,
    available_properties: 3,
    occupancy_rate: 87.5,
    total_tenants: 21,
    total_landlords: 14,
    monthly_collection_rate: 70,
    total_collected: 5890000,
    total_expected: 8420000,
    cash_received: 6340000,
    uf_value: 41290.15,
  },
  cashflow_chart: Array.from({ length: 12 }, (_, i) => ({
    period: `${i === 0 ? 2025 : 2026}-${String(i === 0 ? 12 : i).padStart(2, "0")}`,
    month: "x",
    expected: 1000000,
    collected: i === 11 ? 500000 : 1000000,
  })),
  occupancy_chart: [],
  payment_status_chart: [],
  collection_alert: { type: "info", title: "", count: 0, amount: 0, message: "", next_due_date: null, has_issues: false },
  receivables: [
    {
      id: uid(1),
      rental_id: uid(31),
      due_date: "2026-11-03",
      amount: 450000,
      estimated: false,
      overdue: true,
      late_fee_due: 0,
      property: place(1, "Av. Italia 1420", "depto 52"),
      tenant: person(1, "Camila Rojas"),
      risk_level: "Alto",
    },
    {
      id: uid(2),
      rental_id: uid(32),
      due_date: "2026-11-05",
      amount: 620000,
      estimated: false,
      overdue: true,
      late_fee_due: 0,
      property: place(2, "Los Leones 2270"),
      tenant: person(2, "Matías Soto"),
      risk_level: "Medio",
    },
    {
      id: uid(3),
      rental_id: uid(33),
      due_date: "2026-11-10",
      amount: 380000,
      estimated: false,
      overdue: false,
      late_fee_due: 0,
      property: place(3, "Santa Isabel 0185"),
      tenant: person(3, "Valentina Muñoz"),
      risk_level: null,
    },
    {
      id: uid(4),
      rental_id: uid(34),
      due_date: "2026-11-27",
      amount: 1080000,
      estimated: false,
      overdue: false,
      late_fee_due: 0,
      property: place(4, "Manuel Montt 960"),
      tenant: person(4, "Diego Herrera"),
      risk_level: "Bajo",
    },
  ],
  pending: {
    ending_rentals: {
      count: 2,
      items: [
        { rental_id: uid(35), end_date: "2026-11-21", property: place(5, "Condell 1190"), tenant: person(5, "Ana Pérez") },
        { rental_id: uid(36), end_date: "2026-12-03", property: place(6, "Seminario 410"), tenant: person(6, "Luis Vera") },
      ],
    },
    available_properties: {
      count: 3,
      items: [{ property: place(7, "Vicuña Mackenna 1650", "depto 803"), available_since: "2026-09-27", days: 42 }],
    },
    overdue: { count: 3, amount: 1520000, previous_months_count: 1, previous_months_amount: 450000 },
    upcoming_rentals: {
      count: 1,
      items: [
        {
          rental_id: uid(37),
          start_date: "2026-12-01",
          first_amount: 280000,
          property: place(8, "Bilbao 2875"),
          tenant: person(8, "Rocío Díaz"),
        },
      ],
    },
  },
  movements: [
    {
      type: "payment",
      date: "2026-11-07",
      amount: 410000,
      rental_id: uid(38),
      payment_method: "Transferencia",
      property: place(9, "Marín 560"),
      tenant: person(9, "Pedro Lagos"),
    },
    {
      type: "expense",
      date: "2026-11-06",
      amount: 95000,
      description: "Cambio de calefont",
      category: "Reparación",
      property: place(2, "Los Leones 2270"),
    },
    {
      type: "rental",
      date: "2026-11-05",
      amount: null,
      rental_id: uid(37),
      start_date: "2026-12-01",
      duration_months: 12,
      property: place(8, "Bilbao 2875"),
      tenant: person(8, "Rocío Díaz"),
    },
  ],
  today: "2026-11-08",
  timezone: "America/Santiago",
  agent: null,
};

const rental = makeRental();

const mockDashboard = (value: Partial<ReturnType<typeof useDashboard>>) =>
  vi
    .mocked(useDashboard)
    .mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
      ...value,
    } as never);

function Ubicacion() {
  const { search } = useLocation();
  return <span data-testid="ubicacion">{search}</span>;
}

const renderDashboard = (url = "/dashboard") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/dashboard" element={<Dashboard />} />
      </Routes>
      <Ubicacion />
    </MemoryRouter>,
  );

const tabla = () => screen.getByRole("table");
const filas = () => within(tabla()).getAllByRole("row").slice(1);

describe("RF13 RF12 Resumen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn(); // jsdom no lo implementa
    uiState.showCollectionAlert = true;
    mockDashboard({ data: stats });
    vi.mocked(useRental).mockReturnValue({ data: rental, isLoading: false, isError: false } as never);
  });

  it("encabeza con la fecha, el mes y la frase con las cifras del mes", () => {
    renderDashboard();
    expect(screen.getByText("Domingo 8 de noviembre de 2026")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Noviembre" })).toBeInTheDocument();
    const frase = screen.getByText(/Llevas recaudado/).closest("p")!;
    expect(frase).toHaveTextContent(
      "Llevas recaudado $5.890.000 de los $8.420.000 que se esperan este mes. Quedan cuatro arriendos por cobrar y dos ya están atrasados.",
    );
    // La regla reparte lo esperado: atrasado = cuotas vencidas del mes, por vencer = el resto.
    expect(screen.getByRole("img", { name: /Recaudado 70 %, atrasado 13 %, por vencer 17 %/ })).toBeInTheDocument();
  });

  it("lista lo que falta cobrar del mes y filtra atrasados y esta semana", async () => {
    renderDashboard();
    expect(filas()).toHaveLength(4);
    expect(filas()[0]).toHaveTextContent("03 nov5 días de atrasoAv. Italia 1420, depto 52");
    // B7: el nivel de la evaluación guardada; sin evaluación, una raya.
    expect(filas()[0]).toHaveTextContent("Alto");
    expect(filas()[2]).toHaveTextContent("—");
    expect(screen.getByText("Total por cobrar en noviembre").nextSibling).toHaveTextContent("$2.530.000");

    await userEvent.click(screen.getByRole("button", { name: "Esta semana 1" }));
    expect(filas()).toHaveLength(1);
    expect(filas()[0]).toHaveTextContent("Santa Isabel 0185");
    expect(screen.getByText("Total que vence esta semana").nextSibling).toHaveTextContent("$380.000");
    expect(screen.getByTestId("ubicacion")).toHaveTextContent("?filtro=semana");

    // El enlace de la frase aplica el filtro de atrasados.
    await userEvent.click(screen.getByRole("button", { name: "dos ya están atrasados" }));
    expect(filas()).toHaveLength(2);
    expect(screen.getByText("Total atrasado").nextSibling).toHaveTextContent("$1.070.000");
    expect(screen.getByRole("button", { name: "Atrasados 2" })).toHaveAttribute("aria-pressed", "true");
  });

  it("muestra la cartera, los pendientes y los movimientos del mes", () => {
    renderDashboard();
    const cartera = screen.getByRole("region", { name: "Cartera" });
    expect(cartera).toHaveTextContent("Propiedades24");
    expect(cartera).toHaveTextContent("Ocupación87,5 %");
    expect(cartera).toHaveTextContent("Propietarios14");

    const pendientes = screen.getByRole("region", { name: "Pendientes" });
    expect(pendientes).toHaveTextContent(
      "Dos contratos terminan en las próximas cuatro semanas: Condell 1190 (21 nov) y Seminario 410 (03 dic).",
    );
    expect(pendientes).toHaveTextContent("Vicuña Mackenna 1650, depto 803 lleva 42 días disponible.");
    expect(pendientes).toHaveTextContent("Tres propiedades disponibles en total");
    expect(pendientes).toHaveTextContent("Tres cuotas atrasadas suman $1.520.000.");
    expect(pendientes).toHaveTextContent("Una es de meses anteriores.");
    expect(pendientes).toHaveTextContent(
      "El contrato de Bilbao 2875 parte el 1 de diciembre.La primera cuota, de $280.000, vence ese día.",
    );

    const movimientos = screen.getByRole("region", { name: "Movimientos" });
    expect(movimientos).toHaveTextContent("07 novPago de arriendoMarín 560 · Pedro Lagos · transferencia+$410.000");
    expect(movimientos).toHaveTextContent("06 novGastoCambio de calefont · Los Leones 2270−$95.000");
    expect(movimientos).toHaveTextContent("Contrato firmadoBilbao 2875 · Rocío Díaz · 12 meses desde el 1 de diciembre—");

    expect(screen.getByRole("img", { name: /de diciembre de 2025 a noviembre de 2026/ })).toBeInTheDocument();
    expect(screen.getByText(/se recaudó todo lo esperado/)).toBeInTheDocument();
  });

  it("oculta los pendientes si la preferencia está apagada", () => {
    uiState.showCollectionAlert = false;
    renderDashboard();
    expect(screen.queryByRole("region", { name: "Pendientes" })).not.toBeInTheDocument();
  });

  it("abre la ficha del arriendo desde la tabla y la deja en la URL", async () => {
    renderDashboard();
    await userEvent.click(screen.getByRole("button", { name: "Av. Italia 1420, depto 52" }));

    expect(screen.getByTestId("ubicacion")).toHaveTextContent(`?arriendo=${uid(31)}`);
    expect(useRental).toHaveBeenLastCalledWith(uid(31));
    const ficha = screen.getByRole("dialog");
    expect(within(ficha).getByRole("heading", { name: "Av. Italia 1420, depto 52" })).toBeInTheDocument();
    expect(ficha).toHaveTextContent("La cuota de noviembre venció el 3 de noviembre y lleva 5 días de atraso.");
    expect(ficha).toHaveTextContent("PropietarioMarta Fuentes");
    expect(ficha).toHaveTextContent("Contrato3 sep 2026 – 3 dic 2026");
    expect(ficha).toHaveTextContent("2 de 3 pagadas · 1 con atraso · 1 impaga");
    expect(within(ficha).getByLabelText("Cuota 2, 3 oct 2026: pagada con atraso")).toBeInTheDocument();
    expect(within(ficha).getByRole("link", { name: "Ver pagos" })).toHaveAttribute("href", `/dashboard/arriendos/${uid(31)}/pagos`);

    await userEvent.click(within(ficha).getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("ubicacion")).toHaveTextContent(/^$/);
  });

  it("un enlace con ?arriendo= abre la ficha directamente y al cerrarla queda el resumen", async () => {
    renderDashboard(`/dashboard?arriendo=${uid(31)}&filtro=atrasados`);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("ubicacion")).toHaveTextContent("?filtro=atrasados");
  });

  it("dice cuando no hay cuotas en el mes", () => {
    mockDashboard({
      data: { ...stats, kpis: { ...stats.kpis, total_expected: 0, total_collected: 0 }, receivables: [], movements: [] },
    });
    renderDashboard();
    expect(screen.getByText("No hay cuotas que venzan este mes.")).toBeInTheDocument();
    expect(screen.getByText("No quedan cuotas por cobrar en noviembre.")).toBeInTheDocument();
    expect(screen.getByText("Todavía no hay movimientos este mes.")).toBeInTheDocument();
  });

  it("si falla la carga ofrece reintentar", async () => {
    const refetch = vi.fn();
    mockDashboard({ isError: true, refetch });
    renderDashboard();
    expect(screen.getByText("No se pudo cargar el resumen")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe("RF13 RF12 Resumen: corredor a cargo y roles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    uiState.showCollectionAlert = true;
    mockDashboard({ data: stats });
    vi.mocked(useRental).mockReturnValue({ data: rental, isLoading: false, isError: false } as never);
    vi.mocked(useAgents).mockReturnValue({
      data: [
        { id: uid(2), full_name: "Ana Pérez", role: "ADMIN" },
        { id: uid(5), full_name: "Luis Soto", role: "USER" },
      ],
      isLoading: false,
    } as never);
  });

  it("quien ve toda la cartera elige el corredor del resumen y queda en la URL", async () => {
    vi.mocked(useMe).mockReturnValue({ data: makeProfile() } as never);
    renderDashboard();
    expect(useDashboard).toHaveBeenLastCalledWith("");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Ver el resumen de" }), uid(5));
    expect(screen.getByTestId("ubicacion")).toHaveTextContent(`?corredor=${uid(5)}`);
    expect(useDashboard).toHaveBeenLastCalledWith(uid(5));
  });

  it("una persona natural no elige corredor y el invitado no ve las acciones", () => {
    vi.mocked(useMe).mockReturnValue({
      data: makeProfile({
        role: "GUEST",
        organization: makeOrganizationSummary({ id: uid(3), kind: "natural", display_name: "Marcela Tapia Propiedades" }),
        permissions: { write_portfolio: false },
      }),
    } as never);
    renderDashboard(`/dashboard?corredor=${uid(5)}`);
    expect(screen.queryByRole("combobox", { name: "Ver el resumen de" })).not.toBeInTheDocument();
    expect(useDashboard).toHaveBeenLastCalledWith("");
    expect(screen.queryByRole("link", { name: "Registrar pago" })).not.toBeInTheDocument();
    expect(screen.getByText("Tu rol es Invitado: solo puedes consultar.")).toBeInTheDocument();
  });
});
