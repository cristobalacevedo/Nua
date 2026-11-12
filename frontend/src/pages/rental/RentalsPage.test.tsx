import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, beforeEach } from "vitest";
import RentalsPage from "./RentalsPage";
import { useRental, useRentalActions, useRentalSummary, useRentals } from "../../hooks/useRental";
import { makeRental } from "../../test/fixtures";
import type { RentalSummary } from "../../types/api";

vi.mock("../../hooks/useRisk", () => ({ useRiskAssessments: () => ({ data: [], isLoading: false, isSuccess: true }) }));
vi.mock("../../hooks/useMe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../hooks/useMe")>()),
  useToday: () => "2026-11-08",
  useMe: vi.fn(() => ({ data: undefined })),
  useCanWrite: vi.fn(() => ({ canWrite: true, reason: null })),
  useHasRisk: vi.fn(() => true),
}));
vi.mock("../../hooks/useRental", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../hooks/useRental")>()),
  useRentals: vi.fn(),
  useRentalSummary: vi.fn(),
  useRental: vi.fn(),
  useRentalActions: vi.fn(),
}));

// El formulario de nuevo contrato pide las propiedades disponibles y los arrendatarios libres.
vi.mock("../../utils/api", () => ({
  api: {
    get: vi.fn((url: string) =>
      Promise.resolve({
        data: {
          results: url.includes("properties")
            ? [{ id: 7, street_name: "Bilbao", num1: "2875", num2: null, town_name: "Providencia", price_clp: 980000000 }]
            : [{ id: 9, name: "Rocío", surname: "Díaz", full_name: "Rocío Díaz", rut: "15.555.555-5" }],
        },
      }),
    ),
  },
}));

const summary: RentalSummary = {
  active: { count: 3, monthly: 1350000 },
  ending: { count: 1, monthly: 450000 },
  upcoming: { count: 1, monthly: 400000, next_start: "2026-12-01" },
  ended: { count: 2, monthly: 900000 },
  all: { count: 5, monthly: 2250000 },
};

const ending = makeRental();
const current = makeRental({
  id: 32,
  status: "current",
  end_date: "2027-09-27",
  property_detail: { id: 2, street_name: "Los Leones", num1: "2270", num2: "", town_name: "Providencia", landlord: null },
  tenant_detail: { id: 2, full_name: "Matías Soto", rut: "9.876.543-3" },
  installments: { total: 12, paid: 0, paid_late: 0, overdue: 0, pending: 12, voided: 0 },
  schedule: [{ id: 40, due_date: "2026-09-27", payment_date: null, amount: 450000, voided: false }],
});
const ended = makeRental({
  id: 33,
  status: "ended",
  active: false,
  ended_on: "2026-10-15",
  property_detail: { id: 3, street_name: "Condell", num1: "1190", num2: "", town_name: "Providencia", landlord: null },
  installments: { total: 3, paid: 0, paid_late: 0, overdue: 0, pending: 0, voided: 3 },
  schedule: [{ id: 50, due_date: "2026-11-01", payment_date: null, amount: 450000, voided: true }],
});

const actions = {
  setActive: { mutateAsync: vi.fn(() => Promise.resolve({})), isPending: false },
  remove: { mutateAsync: vi.fn(() => Promise.resolve()), isPending: false },
  create: { mutateAsync: vi.fn(() => Promise.resolve({ id: 99 })), isPending: false },
};

function Ubicacion() {
  const { search } = useLocation();
  return <span data-testid="ubicacion">{decodeURIComponent(search)}</span>;
}
const ubicacion = () => screen.getByTestId("ubicacion").textContent;

const renderPage = (url = "/dashboard/arriendos") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/dashboard/arriendos" element={<RentalsPage />} />
        </Routes>
        <Ubicacion />
      </MemoryRouter>
    </QueryClientProvider>,
  );

const filas = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("Arriendos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useRentals).mockReturnValue({
      data: { count: 3, next: null, previous: null, results: [ending, current, ended] },
      isLoading: false,
      isError: false,
    } as never);
    vi.mocked(useRentalSummary).mockReturnValue({ data: summary } as never);
    vi.mocked(useRental).mockImplementation(((id: number | null) => ({
      data: id === 32 ? current : id === 31 ? ending : undefined,
      isLoading: false,
      isError: false,
    })) as never);
    vi.mocked(useRentalActions).mockReturnValue(actions as never);
  });

  it("resume la cartera y lista los contratos con su estado", () => {
    renderPage();
    expect(screen.getByText(/Tienes/).closest("p")).toHaveTextContent(
      "Tienes tres contratos vigentes que suman $1.350.000 al mes. Uno está por terminar y uno parte el 1 de diciembre.",
    );
    expect(screen.getByRole("button", { name: "Vigentes 3" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Finalizados 2" })).toBeInTheDocument();
    expect(filas()[0]).toHaveTextContent("Av. Italia 1420, depto 52");
    expect(filas()[0]).toHaveTextContent("Termina en 25 días");
    expect(filas()[0]).toHaveTextContent("cuota de noviembre atrasada");
    expect(filas()[0]).toHaveTextContent("2 de 3 pagadas");
    expect(filas()[1]).toHaveTextContent("Vigentehasta 27 sep 2027");
    expect(filas()[2]).toHaveTextContent("Finalizadoel 15 oct 2026");
    expect(screen.getByText("Suma mensual de los contratos vigentes").nextSibling).toHaveTextContent("$1.350.000");
  });

  it("filtra por estado y busca con la API", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Por terminar 1" }));
    expect(ubicacion()).toBe("?filtro=terminar");
    expect(useRentals).toHaveBeenLastCalledWith({ filter: "terminar", search: "", page: 1 });
    expect(screen.getByText("Suma mensual de los que terminan pronto").nextSibling).toHaveTextContent("$450.000");

    await userEvent.type(screen.getByRole("searchbox", { name: "Buscar contratos" }), "leones");
    await waitFor(() => expect(ubicacion()).toBe("?filtro=terminar&q=leones"));
    expect(useRentals).toHaveBeenLastCalledWith({ filter: "terminar", search: "leones", page: 1 });
    expect(useRentalSummary).toHaveBeenCalledWith("leones");
  });

  it("la ficha finaliza el contrato y no deja eliminarlo si tiene pagos", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Av. Italia 1420, depto 52" }));
    expect(ubicacion()).toBe("?arriendo=31");
    const ficha = screen.getByRole("dialog");
    expect(within(ficha).getByRole("button", { name: "Eliminar" })).toBeDisabled();
    expect(ficha).toHaveTextContent("No se puede eliminar: tiene 2 pagos registrados.");

    await userEvent.click(within(ficha).getByRole("button", { name: "Finalizar contrato" }));
    expect(ficha).toHaveTextContent("¿Finalizar el contrato hoy?");
    await userEvent.click(within(ficha).getByRole("button", { name: "Finalizar" }));
    expect(actions.setActive.mutateAsync).toHaveBeenCalledWith({ id: 31, active: false });
  });

  it("elimina un contrato sin pagos después de confirmar", async () => {
    renderPage("/dashboard/arriendos?arriendo=32");
    const ficha = screen.getByRole("dialog");
    await userEvent.click(within(ficha).getByRole("button", { name: "Eliminar" }));
    expect(ficha).toHaveTextContent("Esta acción no se puede deshacer.");
    await userEvent.click(within(ficha).getByRole("button", { name: "Eliminar" }));
    expect(actions.remove.mutateAsync).toHaveBeenCalledWith(32);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("crea un contrato con la vista previa de las cuotas y abre su ficha", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Nuevo arriendo" }));
    expect(ubicacion()).toBe("?nuevo=1");
    const panel = screen.getByRole("dialog", { name: "Nuevo contrato" });

    // Sin elegir nada, el formulario pide los datos con los mensajes del Libro.
    await user.click(within(panel).getByRole("button", { name: "Crear contrato" }));
    expect(await within(panel).findByText("Elige la propiedad.")).toBeInTheDocument();
    expect(within(panel).getByText("Elige el arrendatario.")).toBeInTheDocument();

    await user.click(within(panel).getByRole("combobox", { name: "Propiedad disponible" }));
    await user.click(await screen.findByRole("option", { name: /Bilbao 2875/ }));
    await user.click(within(panel).getByRole("combobox", { name: "Arrendatario" }));
    await user.click(await screen.findByRole("option", { name: /Rocío Díaz/ }));
    // El arriendo no se precarga con el valor de la propiedad (price_clp es su valor, no el arriendo).
    expect(within(panel).getByLabelText("Arriendo mensual")).toHaveValue("");
    await user.type(within(panel).getByLabelText("Arriendo mensual"), "520000");
    await user.selectOptions(within(panel).getByLabelText("Duración"), "6");
    await user.clear(within(panel).getByLabelText("Fecha de inicio"));
    await user.type(within(panel).getByLabelText("Fecha de inicio"), "2027-01-31");

    const preview = within(panel).getByRole("list", { name: "Vista previa de las cuotas" });
    expect(preview).toHaveTextContent("0131 ene 2027$520.000");
    expect(preview).toHaveTextContent("0228 feb 2027"); // relativedelta: el 31 pasa al último día de febrero
    expect(within(panel).getByText("Total del contrato").nextSibling).toHaveTextContent("$3.120.000");

    await user.click(within(panel).getByRole("button", { name: "Crear contrato" }));
    await waitFor(() =>
      expect(actions.create.mutateAsync).toHaveBeenCalledWith({
        property: 7,
        tenant: 9,
        price_clp: 520000,
        duration_months: 6,
        start_date: "2027-01-31",
        payment_method: "Transferencia",
        is_prorated: false,
        prorated_amount: null,
      }),
    );
    await waitFor(() => expect(ubicacion()).toBe("?arriendo=99"));
  });
});
