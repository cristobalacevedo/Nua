import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, beforeEach } from "vitest";
import RentalsPage from "./RentalsPage";
import { useRental, useRentalActions, useRentalSummary, useRentals } from "../../hooks/useRental";
import { usePersonActions } from "../../hooks/usePeople";
import { usePredict, useSaveAssessment, useScoringOptions } from "../../hooks/useRisk";
import { useUf } from "../../hooks/useDashboard";
import { makeRental, uid } from "../../test/fixtures";
import type { RentalSummary } from "../../types/api";

vi.mock("../../components/rental/RentalHistory", () => ({ RentalHistory: () => null }));
vi.mock("../../hooks/useRisk", () => ({
  useRiskAssessments: () => ({ data: [], isLoading: false, isSuccess: true }),
  useScoringOptions: vi.fn(),
  usePredict: vi.fn(),
  useSaveAssessment: vi.fn(),
}));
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
vi.mock("../../hooks/useDashboard", () => ({ useUf: vi.fn() }));
vi.mock("../../hooks/usePeople", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../hooks/usePeople")>()),
  usePersonActions: vi.fn(),
}));
vi.mock("../../hooks/useCoreData", () => ({
  useBanks: () => ({ data: [{ id: 2, name: "BancoEstado" }] }),
  useBankAccountTypes: () => ({ data: [{ id: 2, name: "Cuenta vista" }] }),
}));

// El formulario de nuevo contrato pide las propiedades disponibles y los arrendatarios libres.
vi.mock("../../utils/api", () => ({
  api: {
    get: vi.fn((url: string) =>
      Promise.resolve({
        data: {
          results: url.includes("properties")
            ? [{ id: uid(7), street_name: "Bilbao", num1: "2875", num2: null, town_name: "Providencia", property_type_name: "Departamento", price_clp: 980000000 }]
            : [{ id: uid(9), name: "Rocío", surname: "Díaz", full_name: "Rocío Díaz", rut: "15.555.555-5" }],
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
  id: uid(32),
  status: "current",
  end_date: "2027-09-27",
  property_detail: { id: uid(2), street_name: "Los Leones", num1: "2270", num2: "", town_name: "Providencia", landlord: null },
  tenant_detail: { id: uid(2), full_name: "Matías Soto", rut: "9.876.543-3" },
  installments: { total: 12, paid: 0, paid_late: 0, overdue: 0, pending: 12, voided: 0 },
  schedule: [{ id: uid(40), due_date: "2026-09-27", payment_date: null, amount: 450000, amount_uf: null, estimated: false, voided: false, late_fee: 0, late_fee_due: 0 }],
});
const ended = makeRental({
  id: uid(33),
  status: "ended",
  active: false,
  ended_on: "2026-10-15",
  property_detail: { id: uid(3), street_name: "Condell", num1: "1190", num2: "", town_name: "Providencia", landlord: null },
  installments: { total: 3, paid: 0, paid_late: 0, overdue: 0, pending: 0, voided: 3 },
  schedule: [{ id: uid(50), due_date: "2026-11-01", payment_date: null, amount: 450000, amount_uf: null, estimated: false, voided: true, late_fee: 0, late_fee_due: 0 }],
});

const actions = {
  setActive: { mutateAsync: vi.fn(() => Promise.resolve({})), isPending: false },
  remove: { mutateAsync: vi.fn(() => Promise.resolve()), isPending: false },
  create: { mutateAsync: vi.fn(() => Promise.resolve({ id: uid(99) })), isPending: false },
};
const personActions = {
  create: {
    mutateAsync: vi.fn(() =>
      Promise.resolve({ id: uid(77), name: "Ana Luisa", surname: "Cortés Peña", full_name: "Ana Luisa Cortés Peña", rut: "10.345.678-9" }),
    ),
    isPending: false,
  },
  update: { mutateAsync: vi.fn(), isPending: false },
  remove: { mutateAsync: vi.fn(), isPending: false },
};

// Riesgo desde el contrato.
const RM = "Región Metropolitana de Santiago";
const scoringOptions = {
  regiones: [{ id: 13, name: RM, comunas: ["Providencia", "Santiago", "Ñuñoa"] }],
  comunas: ["Providencia", "Santiago", "Ñuñoa"],
  tipos_propiedad: ["Departamento", "Casa"],
  comuna_region_map: {},
  presets: {},
};
const predict = {
  mutateAsync: vi.fn(() =>
    Promise.resolve({
      risk_score: 72,
      delinquency_probability: 0.12,
      risk_level: "Bajo",
      ratio_arriendo_sueldo: 0.26,
      risk_factors: [{ severity: "low", message: "Carga del arriendo razonable." }],
      recommendation: "Riesgo bajo.",
    }),
  ),
  isPending: false,
};
const saveAssessment = { mutateAsync: vi.fn(() => Promise.resolve({})), isPending: false };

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

describe("RF05 Arriendos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useRentals).mockReturnValue({
      data: { count: 3, next: null, previous: null, results: [ending, current, ended] },
      isLoading: false,
      isError: false,
    } as never);
    vi.mocked(useRentalSummary).mockReturnValue({ data: summary } as never);
    vi.mocked(useUf).mockReturnValue({ data: { date: "2026-11-08", value: 40000 } } as never);
    vi.mocked(useRental).mockImplementation(((id: string | null) => ({
      data: id === uid(32) ? current : id === uid(31) ? ending : undefined,
      isLoading: false,
      isError: false,
    })) as never);
    vi.mocked(useRentalActions).mockReturnValue(actions as never);
    vi.mocked(usePersonActions).mockReturnValue(personActions as never);
    vi.mocked(useScoringOptions).mockReturnValue({ data: scoringOptions, isLoading: false, isError: false } as never);
    vi.mocked(usePredict).mockReturnValue(predict as never);
    vi.mocked(useSaveAssessment).mockReturnValue(saveAssessment as never);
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
    await waitFor(() => expect(ubicacion()).toBe("?filtro=terminar"));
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
    await waitFor(() => expect(ubicacion()).toBe(`?arriendo=${uid(31)}`));
    const ficha = screen.getByRole("dialog");
    expect(within(ficha).getByRole("button", { name: "Eliminar" })).toBeDisabled();
    expect(ficha).toHaveTextContent("No se puede eliminar: tiene 2 pagos registrados.");

    await userEvent.click(within(ficha).getByRole("button", { name: "Finalizar contrato" }));
    expect(ficha).toHaveTextContent("¿Finalizar el contrato hoy?");
    await userEvent.click(within(ficha).getByRole("button", { name: "Finalizar" }));
    expect(actions.setActive.mutateAsync).toHaveBeenCalledWith({ id: uid(31), active: false });
  });

  it("elimina un contrato sin pagos después de confirmar", async () => {
    renderPage(`/dashboard/arriendos?arriendo=${uid(32)}`);
    const ficha = screen.getByRole("dialog");
    await userEvent.click(within(ficha).getByRole("button", { name: "Eliminar" }));
    expect(ficha).toHaveTextContent("Esta acción no se puede deshacer.");
    await userEvent.click(within(ficha).getByRole("button", { name: "Eliminar" }));
    expect(actions.remove.mutateAsync).toHaveBeenCalledWith(uid(32));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("crea un contrato con la vista previa de las cuotas y abre su ficha", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Nuevo arriendo" }));
    await waitFor(() => expect(ubicacion()).toBe("?nuevo=1"));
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
    await user.type(within(panel).getByLabelText("Fecha de inicio"), "31/01/2027");

    const preview = within(panel).getByRole("list", { name: "Vista previa de las cuotas" });
    expect(preview).toHaveTextContent("0131 ene 2027$520.000");
    expect(preview).toHaveTextContent("0228 feb 2027"); // relativedelta: el 31 pasa al último día de febrero
    expect(within(panel).getByText("Total del contrato").nextSibling).toHaveTextContent("$3.120.000");

    await user.click(within(panel).getByRole("button", { name: "Crear contrato" }));
    await waitFor(() =>
      expect(actions.create.mutateAsync).toHaveBeenCalledWith({
        property: uid(7),
        tenant: uid(9),
        is_uf: false,
        price_clp: 520000,
        duration_months: 6,
        start_date: "2027-01-31",
        payment_method: "Transferencia",
        is_prorated: false,
        prorated_amount: null,
      }),
    );
    await waitFor(() => expect(ubicacion()).toBe(`?arriendo=${uid(99)}`));
  });

  it("RF08 pacta la multa por atraso con un ejemplo y sus topes, y la envía con el contrato", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Nuevo arriendo" }));
    const panel = screen.getByRole("dialog", { name: "Nuevo contrato" });
    await user.click(within(panel).getByRole("combobox", { name: "Propiedad disponible" }));
    await user.click(await screen.findByRole("option", { name: /Bilbao 2875/ }));
    await user.click(within(panel).getByRole("combobox", { name: "Arrendatario" }));
    await user.click(await screen.findByRole("option", { name: /Rocío Díaz/ }));
    await user.type(within(panel).getByLabelText("Arriendo mensual"), "500000");
    await user.selectOptions(within(panel).getByLabelText("Multa por atraso"), "daily");
    const percent = within(panel).getByLabelText("Porcentaje por día");
    await user.type(percent, "6");
    await user.type(within(panel).getByLabelText("Días de gracia"), "40");
    await user.click(within(panel).getByRole("button", { name: "Crear contrato" }));
    expect(await within(panel).findByText("El máximo es 5 % por día.")).toBeInTheDocument();
    expect(within(panel).getByText("Entre 0 y 30 días.")).toBeInTheDocument();
    expect(actions.create.mutateAsync).not.toHaveBeenCalled();
    await user.clear(percent);
    await user.type(percent, "0,5");
    await user.clear(within(panel).getByLabelText("Días de gracia"));
    await user.type(within(panel).getByLabelText("Días de gracia"), "5");
    expect(panel).toHaveTextContent("Con 10 días de atraso, la multa sería de $12.500.");
    await user.click(within(panel).getByRole("button", { name: "Crear contrato" }));
    await waitFor(() =>
      expect(actions.create.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ late_fee_type: "daily", late_fee_value: "0.50", late_fee_grace_days: 5 }),
      ),
    );
  });

  it("crea un contrato en UF: cambia el campo, muestra los pesos de hoy y envía el canon en UF", async () => {
    const user = userEvent.setup();
    renderPage("/dashboard/arriendos?nuevo=1");
    const panel = screen.getByRole("dialog", { name: "Nuevo contrato" });
    await user.click(within(panel).getByRole("combobox", { name: "Propiedad disponible" }));
    await user.click(await screen.findByRole("option", { name: /Bilbao 2875/ }));
    await user.click(within(panel).getByRole("combobox", { name: "Arrendatario" }));
    await user.click(await screen.findByRole("option", { name: /Rocío Díaz/ }));

    // Lo escrito en pesos no pasa a UF.
    await user.type(within(panel).getByLabelText("Arriendo mensual"), "520000");
    await user.selectOptions(within(panel).getByLabelText("Moneda"), "UF");
    expect(within(panel).getByLabelText("Arriendo mensual")).toHaveValue("");
    expect(within(panel).getByText(/con la UF del día en que vence/)).toBeInTheDocument();

    await user.type(within(panel).getByLabelText("Arriendo mensual"), "18,5");
    expect(within(panel).getByText("$740.000 con la UF de hoy")).toBeInTheDocument();
    await user.selectOptions(within(panel).getByLabelText("Duración"), "6");
    await user.clear(within(panel).getByLabelText("Fecha de inicio"));
    await user.type(within(panel).getByLabelText("Fecha de inicio"), "16/11/2026");
    await user.click(within(panel).getByLabelText("La primera cuota va prorrateada"));
    expect(within(panel).getByLabelText("Monto de la primera cuota")).toHaveValue("9,25"); // 15 de 30 días

    const preview = within(panel).getByRole("list", { name: "Vista previa de las cuotas" });
    expect(preview).toHaveTextContent("0116 nov 2026UF 9,25");
    expect(preview).toHaveTextContent("0216 dic 2026UF 18,50");
    expect(within(panel).getByText("Total del contrato").nextSibling).toHaveTextContent("UF 101,75");

    await user.click(within(panel).getByRole("button", { name: "Crear contrato" }));
    await waitFor(() =>
      expect(actions.create.mutateAsync).toHaveBeenCalledWith({
        property: uid(7),
        tenant: uid(9),
        is_uf: true,
        price_uf: "18.50",
        prorated_uf: "9.25",
        duration_months: 6,
        start_date: "2026-11-16",
        payment_method: "Transferencia",
        is_prorated: true,
      }),
    );
  });

  it("la lista y la ficha de un contrato en UF muestran el canon y su valor en pesos", () => {
    const inUf = makeRental({ is_uf: true, price_uf: "18.50", price_clp: 740000, is_prorated: true, prorated_uf: "9.25" });
    vi.mocked(useRentals).mockReturnValue({ data: { count: 1, results: [inUf] }, isLoading: false, isError: false } as never);
    vi.mocked(useRental).mockReturnValue({ data: inUf, isLoading: false, isError: false } as never);
    renderPage(`/dashboard/arriendos?arriendo=${uid(31)}`);
    expect(screen.getByRole("row", { name: /Av. Italia 1420.*\$740\.000 ?UF 18,50/ })).toBeInTheDocument();
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByText("Arriendo mensual").parentElement).toHaveTextContent("UF 18,50");
    expect(within(sheet).getByText("Con la UF de hoy").parentElement).toHaveTextContent("$740.000");
    expect(within(sheet).getByText("Primera cuota (prorrateada)").parentElement).toHaveTextContent("UF 9,25");
  });

  it("crea el arrendatario sin salir del contrato y lo deja elegido", async () => {
    const user = userEvent.setup();
    renderPage("/dashboard/arriendos?nuevo=1");
    const contrato = screen.getByRole("dialog", { name: "Nuevo contrato" });
    await user.click(within(contrato).getByRole("combobox", { name: "Propiedad disponible" }));
    await user.click(await screen.findByRole("option", { name: /Bilbao 2875/ }));
    await user.type(within(contrato).getByLabelText("Arriendo mensual"), "520000");
    await user.selectOptions(within(contrato).getByLabelText("Duración"), "6");

    await user.click(within(contrato).getByRole("button", { name: "Crear arrendatario" }));
    const persona = screen.getByRole("dialog", { name: "Nuevo arrendatario" });
    expect(persona).toHaveTextContent("Al crearlo queda elegido en el nuevo contrato.");
    await waitFor(() => expect(ubicacion()).toBe("?nuevo=1"));

    await user.type(within(persona).getByLabelText("Nombre"), "Ana Luisa");
    await user.type(within(persona).getByLabelText("Apellidos"), "Cortés Peña");
    await user.type(within(persona).getByLabelText("RUT"), "103456789");
    await user.type(within(persona).getByLabelText("Email"), "ana@ejemplo.cl");
    await user.type(within(persona).getByLabelText("Teléfono"), "+56 9 5678 9123");
    await user.selectOptions(within(persona).getByLabelText("Banco"), "2");
    await user.selectOptions(within(persona).getByLabelText("Tipo de cuenta"), "2");
    await user.type(within(persona).getByLabelText("Número de cuenta"), "123456");
    await user.click(within(persona).getByRole("button", { name: "Crear" }));

    // Vuelve al contrato con lo escrito y el arrendatario nuevo elegido (aunque la lista aún no lo traiga).
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nuevo arrendatario" })).not.toBeInTheDocument());
    expect(usePersonActions).toHaveBeenCalledWith("arrendatarios");
    expect(within(contrato).getByRole("combobox", { name: "Arrendatario" })).toHaveValue("Ana Luisa Cortés Peña · 10.345.678-9");
    expect(within(contrato).getByRole("combobox", { name: "Propiedad disponible" })).toHaveValue("Bilbao 2875 · Providencia");
    expect(within(contrato).getByLabelText("Arriendo mensual")).toHaveValue("$520.000");
    expect(within(contrato).getByLabelText("Duración")).toHaveValue("6");
    expect(actions.create.mutateAsync).not.toHaveBeenCalled();

    await user.click(within(contrato).getByRole("button", { name: "Crear contrato" }));
    await waitFor(() =>
      expect(actions.create.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ property: uid(7), tenant: uid(77), price_clp: 520000 })),
    );
  });

  it("evalúa el riesgo con los datos del contrato, lo guarda en la ficha y vuelve sin perder nada", async () => {
    const user = userEvent.setup();
    renderPage("/dashboard/arriendos?nuevo=1");
    const contrato = screen.getByRole("dialog", { name: "Nuevo contrato" });
    await user.click(within(contrato).getByRole("combobox", { name: "Propiedad disponible" }));
    await user.click(await screen.findByRole("option", { name: /Bilbao 2875/ }));
    await user.click(within(contrato).getByRole("combobox", { name: "Arrendatario" }));
    await user.click(await screen.findByRole("option", { name: /Rocío Díaz/ }));
    await user.type(within(contrato).getByLabelText("Arriendo mensual"), "520000");
    await user.selectOptions(within(contrato).getByLabelText("Duración"), "3");

    await user.click(within(contrato).getByRole("button", { name: "Evaluar su riesgo" }));
    const riesgo = screen.getByRole("dialog", { name: "Evaluar el riesgo" });
    await waitFor(() => expect(ubicacion()).toBe("?nuevo=1"));
    expect(riesgo).toHaveTextContent("De Rocío Díaz, con los datos del contrato.");
    // Parte con la comuna de la propiedad, el arriendo y la duración del contrato (3 meses se agrega a la lista).
    expect(within(riesgo).getByLabelText("Comuna")).toHaveValue("Providencia");
    expect(within(riesgo).getByLabelText("Tipo de propiedad")).toHaveValue("Departamento");
    expect(within(riesgo).getByLabelText("Arriendo mensual")).toHaveValue("$520.000");
    expect(within(riesgo).getByLabelText("Duración del contrato")).toHaveValue("3");

    await user.type(within(riesgo).getByLabelText("Sueldo líquido"), "2000000");
    await user.click(within(riesgo).getByRole("button", { name: "Evaluar" }));
    expect(predict.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ comuna: "Providencia", monto_arriendo_clp: 520000, duracion_meses: 3, sueldo_liquido_clp: 2000000 }),
    );
    const resultado = await within(riesgo).findByRole("region", { name: "Resultado" });
    await waitFor(() => expect(resultado).toHaveTextContent("Bajopuntaje 72 de 100"));

    await user.click(within(resultado).getByRole("button", { name: "Guardar en la ficha de Rocío Díaz" }));
    expect(saveAssessment.mutateAsync).toHaveBeenCalledWith({
      inputs: expect.objectContaining({ sueldo_liquido_clp: 2000000 }),
      person: uid(9),
      rental: null,
    });
    expect(await within(resultado).findByRole("button", { name: "Guardada en su ficha" })).toBeDisabled();

    await user.click(within(riesgo).getByRole("button", { name: "Volver al contrato" }));
    expect(screen.queryByRole("dialog", { name: "Evaluar el riesgo" })).not.toBeInTheDocument();
    expect(within(contrato).getByLabelText("Arriendo mensual")).toHaveValue("$520.000");
    expect(within(contrato).getByRole("combobox", { name: "Arrendatario" })).toHaveValue("Rocío Díaz · 15.555.555-5");
    expect(within(contrato).getByLabelText("Duración")).toHaveValue("3");

    // Al volver a abrirla, lo del postulante y el resultado siguen ahí.
    await user.click(within(contrato).getByRole("button", { name: "Evaluar su riesgo" }));
    const otraVez = screen.getByRole("dialog", { name: "Evaluar el riesgo" });
    expect(within(otraVez).getByLabelText("Sueldo líquido")).toHaveValue("$2.000.000");
    expect(within(otraVez).getByRole("region", { name: "Resultado" })).toHaveTextContent("Bajopuntaje 72 de 100");
  });
});
