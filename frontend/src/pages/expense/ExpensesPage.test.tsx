import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, it, expect, vi, beforeEach } from "vitest";
import ExpensesPage from "./ExpensesPage";
import { useExpense, useExpenseActions, useExpenses } from "../../hooks/useExpenses";
import type { Expense } from "../../types/api";
import { uid } from "../../test/fixtures";

// La boleta se pide con la sesión (useFile): aquí basta con su dirección.
vi.mock("../../hooks/useFile", () => ({ useFileUrl: (src: string | null) => ({ url: src, isError: false }) }));
vi.mock("../../hooks/useMe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../hooks/useMe")>()),
  useToday: () => "2026-11-09",
  useMe: vi.fn(() => ({ data: undefined })),
  useCanWrite: vi.fn(() => ({ canWrite: true, reason: null })),
  useHasRisk: vi.fn(() => true),
}));
vi.mock("../../hooks/useExpenses", () => ({ useExpenses: vi.fn(), useExpense: vi.fn(), useExpenseActions: vi.fn() }));
vi.mock("../../hooks/useProperties", () => ({
  usePropertyOptions: () => ({
    data: [{ id: uid(3), street_name: "Av. Italia", num1: "1420", num2: "depto 52", town_name: "Ñuñoa" }],
    isLoading: false,
  }),
}));

const place = (id: number, address: string) => ({
  id: uid(id),
  address,
  unit: "",
  town: "Ñuñoa",
  landlord: { id: uid(7), full_name: "Patricia Valenzuela" },
});
const italia = place(3, "Av. Italia 1420");
const leones = place(4, "Los Leones 2270");
const expense = (
  id: number,
  date: string,
  category: Expense["category"],
  description: string,
  amount: number,
  p = italia,
  invoice: string | null = null,
) =>
  ({
    id: uid(id),
    date,
    category,
    description,
    amount,
    property: p.id,
    property_name: p.address,
    property_detail: p,
    invoice_image: invoice,
    created_at: "",
    updated_at: "",
  }) as Expense;

const expenses = [
  expense(1, "2026-11-07", "Reparación", "Cambio de calefont", 185000, italia, "http://localhost:8000/media/expenses/boleta.png"),
  expense(2, "2026-11-03", "Mantenimiento", "Limpieza de canaletas", 45000, leones),
  expense(3, "2026-10-21", "Impuestos", "Contribuciones 4.ª cuota", 128400),
  expense(4, "2026-09-12", "Reparación", "Filtración en baño", 96000, leones),
];

const actions = {
  create: { mutateAsync: vi.fn(() => Promise.resolve({ id: uid(70) })), isPending: false },
  remove: { mutateAsync: vi.fn(() => Promise.resolve()), isPending: false },
};

function Ubicacion() {
  const { search } = useLocation();
  return <span data-testid="ubicacion">{decodeURIComponent(search)}</span>;
}
const ubicacion = () => screen.getByTestId("ubicacion").textContent;

const renderPage = (url = "/dashboard/gastos") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/dashboard/gastos" element={<ExpensesPage />} />
      </Routes>
      <Ubicacion />
    </MemoryRouter>,
  );

describe("RF04 Gastos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useExpenses).mockReturnValue({ data: expenses, isLoading: false, isError: false } as never);
    vi.mocked(useExpense).mockImplementation(((id: string | null) => ({
      data: expenses.find((e) => e.id === id),
      isLoading: false,
      isError: false,
    })) as never);
    vi.mocked(useExpenseActions).mockReturnValue(actions as never);
  });

  it("resume el período y agrupa el registro por mes con subtotales", () => {
    renderPage();
    // Últimos 3 meses: desde el 1 de septiembre.
    expect(useExpenses).toHaveBeenCalledWith({ from: "2026-09-01", to: "2026-11-09" });
    expect(screen.getByText(/En noviembre van/).closest("p")).toHaveTextContent(
      "En noviembre van $230.000 en gastos. Desde septiembre suman $454.400; la mayor parte, 62 %, se fue en reparación.",
    );
    const noviembre = screen.getByRole("region", { name: "Noviembre 2026" });
    expect(noviembre).toHaveTextContent("2 gastos · $230.000");
    expect(noviembre).toHaveTextContent("07 novCambio de calefontAv. Italia 1420");
    expect(noviembre).toHaveTextContent("Boleta");
    expect(screen.getByText("Total").nextSibling).toHaveTextContent("$454.400");
    expect(screen.getByRole("region", { name: "Por categoría" })).toHaveTextContent("Reparación$281.000");
    expect(screen.getByRole("region", { name: "Por propiedad" })).toHaveTextContent("Av. Italia 1420$313.400");
  });

  it("filtra por categoría, propiedad y período", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Reparación 2" }));
    await waitFor(() => expect(ubicacion()).toBe("?categoria=Reparación"));
    expect(screen.getByText("Total").nextSibling).toHaveTextContent("$281.000");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Propiedad" }), uid(4));
    expect(screen.getByText("Total").nextSibling).toHaveTextContent("$96.000");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Período" }), "anio");
    expect(useExpenses).toHaveBeenLastCalledWith({ from: "2026-01-01", to: "2026-11-09" });
  });

  it("la ficha muestra la boleta y elimina el gasto después de confirmar", async () => {
    renderPage(`/dashboard/gastos?gasto=${uid(1)}`);
    const ficha = screen.getByRole("dialog");
    expect(ficha).toHaveTextContent("Reparación · 7 de noviembre de 2026");
    expect(ficha).toHaveTextContent("PropietarioPatricia Valenzuela");
    expect(within(ficha).getByRole("img", { name: "Boleta de Cambio de calefont" })).toHaveAttribute(
      "src",
      "http://localhost:8000/media/expenses/boleta.png",
    );
    await userEvent.click(within(ficha).getByRole("button", { name: "Eliminar gasto" }));
    await userEvent.click(within(ficha).getByRole("button", { name: "Eliminar" }));
    expect(actions.remove.mutateAsync).toHaveBeenCalledWith(uid(1));
  });

  it("registra un gasto con su boleta y abre la ficha", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Registrar gasto" }));
    const panel = screen.getByRole("dialog", { name: "Registrar gasto" });
    await user.click(within(panel).getByRole("button", { name: "Guardar gasto" }));
    expect(await within(panel).findByText("Elige la propiedad.")).toBeInTheDocument();
    expect(within(panel).getByText("Falta el monto.")).toBeInTheDocument();

    await user.click(within(panel).getByRole("combobox", { name: "Propiedad" }));
    await user.click(await screen.findByRole("option", { name: "Av. Italia 1420, depto 52 · Ñuñoa" }));
    await user.selectOptions(within(panel).getByLabelText("Categoría"), "Impuestos");
    await user.type(within(panel).getByLabelText("Monto"), "128400");
    await user.type(within(panel).getByLabelText("Descripción"), "Contribuciones 1.ª cuota");
    const boleta = new File(["png"], "boleta.png", { type: "image/png" });
    await user.upload(within(panel).getByLabelText("Boleta o factura"), boleta);
    await user.click(within(panel).getByRole("button", { name: "Guardar gasto" }));

    await waitFor(() =>
      expect(actions.create.mutateAsync).toHaveBeenCalledWith({
        property: uid(3),
        category: "Impuestos",
        amount: 128400,
        description: "Contribuciones 1.ª cuota",
        date: "2026-11-09",
        invoice: boleta,
      }),
    );
    await waitFor(() => expect(ubicacion()).toBe(`?gasto=${uid(70)}`));
  });
});
