import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, beforeEach } from "vitest";
import RiskPage from "./RiskPage";
import { RiskSection } from "../../components/risk/RiskSection";
import { usePredict, useRiskAssessments, useSaveAssessment, useScoringOptions } from "../../hooks/useRisk";
import { useCanWrite, useHasRisk, useMe } from "../../hooks/useMe";
import { usePersonActions } from "../../hooks/usePeople";
import { makeOrganizationSummary, makeProfile, uid } from "../../test/fixtures";
import type { RiskAssessment, ScoringOptions, ScoringResult } from "../../types/api";

vi.mock("../../hooks/useRisk", () => ({
  useScoringOptions: vi.fn(),
  usePredict: vi.fn(),
  useSaveAssessment: vi.fn(),
  useRiskAssessments: vi.fn(),
}));
vi.mock("../../hooks/useMe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../hooks/useMe")>()),
  useMe: vi.fn(() => ({ data: undefined })),
  useCanWrite: vi.fn(() => ({ canWrite: true, reason: null })),
  useHasRisk: vi.fn(() => true),
}));
vi.mock("../../hooks/usePeople", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../hooks/usePeople")>()),
  usePersonActions: vi.fn(),
}));
vi.mock("../../hooks/useCoreData", () => ({
  useBanks: () => ({ data: [{ id: 2, name: "BancoEstado" }] }),
  useBankAccountTypes: () => ({ data: [{ id: 2, name: "Cuenta vista" }] }),
}));
vi.mock("../../utils/api", () => ({
  api: {
    get: vi.fn(() =>
      Promise.resolve({
        data: {
          results: [
            {
              id: uid(1),
              name: "Camila",
              surname: "Rojas",
              rut: "12.345.678-5",
              summary: {
                active_rental: { id: uid(31), property: { id: uid(1), address: "Av. Italia 1420", unit: "", town: "Ñuñoa" } },
                rentals: 1,
              },
            },
          ],
        },
      }),
    ),
  },
}));

const RM = "Región Metropolitana de Santiago";
const preset = (comuna: string, monto: number, sueldo: number) => ({
  nombre: comuna,
  region: RM,
  comuna,
  tipo_propiedad: "Departamento" as const,
  monto_arriendo_clp: monto,
  sueldo_liquido_clp: sueldo,
  duracion_meses: 12,
  edad_arrendatario: 30,
  antiguedad_laboral_meses: 24,
  morosidad_previa_dicom: 0,
  atrasos_ultimos_6m: 0,
  dias_atraso_promedio: 0,
});
const options: ScoringOptions = {
  regiones: [{ id: 13, name: RM, comunas: ["Providencia", "Santiago", "Ñuñoa"] }],
  comunas: ["Providencia", "Santiago", "Ñuñoa"],
  tipos_propiedad: ["Departamento", "Casa"],
  comuna_region_map: {},
  presets: {
    solvente: preset("Providencia", 650000, 2600000),
    medio: preset("Santiago", 430000, 1200000),
    riesgoso: { ...preset("Ñuñoa", 480000, 1170000), atrasos_ultimos_6m: 3, dias_atraso_promedio: 6 },
  },
};
const output = {
  risk_score: 5.2,
  delinquency_probability: 0.9485,
  delinquency_percentage: 94.85,
  risk_level: "Alto",
  risk_color: "error",
  is_high_risk: true,
  ratio_arriendo_sueldo: 0.4103,
  ratio_percentage: 41.03,
  risk_factors: [{ severity: "high", message: "Carga financiera crítica." }],
  recommendation: "Riesgo crítico de morosidad.",
  evaluated_features: {},
} as unknown as ScoringResult;

const predict = { mutateAsync: vi.fn(() => Promise.resolve(output)), isPending: false };
const save = { mutateAsync: vi.fn(() => Promise.resolve({})), isPending: false };
const personActions = {
  create: {
    mutateAsync: vi.fn(() => Promise.resolve({ id: uid(77), name: "Ana Luisa", surname: "Cortés Peña", rut: "10.345.678-9", summary: null })),
    isPending: false,
  },
  update: { mutateAsync: vi.fn(), isPending: false },
  remove: { mutateAsync: vi.fn(), isPending: false },
};

const renderPage = (url = "/dashboard/riesgo") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/dashboard/riesgo" element={<RiskPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("RF09 Riesgo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useScoringOptions).mockReturnValue({ data: options, isLoading: false, isError: false } as never);
    vi.mocked(usePredict).mockReturnValue(predict as never);
    vi.mocked(useSaveAssessment).mockReturnValue(save as never);
    vi.mocked(usePersonActions).mockReturnValue(personActions as never);
  });

  it("parte con el ejemplo sólido y evalúa con los datos del formulario", async () => {
    renderPage();
    expect(screen.getByLabelText("Comuna")).toHaveValue("Providencia");
    expect(screen.getByLabelText("Arriendo mensual")).toHaveValue("$650.000");
    await userEvent.click(screen.getByRole("button", { name: "riesgoso" }));
    expect(screen.getByLabelText("Comuna")).toHaveValue("Ñuñoa");
    expect(screen.getByLabelText("Cuotas con atraso (6 meses)")).toHaveValue(3);
    await userEvent.click(screen.getByRole("button", { name: "Evaluar" }));
    expect(predict.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ comuna: "Ñuñoa", monto_arriendo_clp: 480000, atrasos_ultimos_6m: 3 }),
    );

    const resultado = screen.getByRole("region", { name: "Resultado" });
    expect(resultado).toHaveTextContent("Altopuntaje 5 de 100");
    expect(resultado).toHaveTextContent("Probabilidad estimada de atraso: 95 %");
    expect(resultado).toHaveTextContent("Carga del arriendo41 %");
    expect(resultado).toHaveTextContent("Carga financiera crítica.");
    expect(resultado).toHaveTextContent("Riesgo crítico de morosidad.");
  });

  it("pide el arriendo y el sueldo antes de evaluar", async () => {
    renderPage();
    await userEvent.clear(screen.getByLabelText("Sueldo líquido"));
    await userEvent.click(screen.getByRole("button", { name: "Evaluar" }));
    expect(screen.getByText("Falta el sueldo líquido.")).toBeInTheDocument();
    expect(predict.mutateAsync).not.toHaveBeenCalled();
  });

  it("DEF-17: no evalúa días de atraso sin cuotas atrasadas, ni un sueldo de $1", async () => {
    renderPage();
    await userEvent.type(screen.getByLabelText("Días promedio de atraso"), "10");
    await userEvent.click(screen.getByRole("button", { name: "Evaluar" }));
    expect(screen.getByText(/Hay días de atraso, pero ninguna cuota con atraso/)).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Sueldo líquido"));
    await userEvent.type(screen.getByLabelText("Sueldo líquido"), "1");
    await userEvent.click(screen.getByRole("button", { name: "Evaluar" }));
    expect(screen.getByText(/al menos \$100\.000/)).toBeInTheDocument();
    expect(predict.mutateAsync).not.toHaveBeenCalled();
  });

  it("guarda la evaluación en la ficha del arrendatario y de su contrato", async () => {
    renderPage(`/dashboard/riesgo?arrendatario=${uid(1)}`);
    await userEvent.click(screen.getByRole("button", { name: "Evaluar" }));
    const resultado = screen.getByRole("region", { name: "Resultado" });
    await waitFor(() =>
      expect(within(resultado).getByRole("combobox", { name: "Arrendatario" })).toHaveValue("Camila Rojas · 12.345.678-5"),
    );
    expect(within(resultado).getByRole("checkbox", { name: "También en su contrato vigente (Av. Italia 1420)" })).toBeChecked();
    await userEvent.click(within(resultado).getByRole("button", { name: "Guardar evaluación" }));
    expect(save.mutateAsync).toHaveBeenCalledWith({
      inputs: expect.objectContaining({ comuna: "Providencia", monto_arriendo_clp: 650000 }),
      person: uid(1),
      rental: uid(31),
    });
  });

  it("DEF-26 en solo lectura evalúa, pero no ofrece guardar en una ficha", async () => {
    vi.mocked(useCanWrite).mockReturnValue({ canWrite: false, reason: "Tu rol es Invitado: solo puedes consultar." });
    renderPage(`/dashboard/riesgo?arrendatario=${uid(1)}`);
    await userEvent.click(screen.getByRole("button", { name: "Evaluar" }));
    const resultado = screen.getByRole("region", { name: "Resultado" });
    expect(resultado).toHaveTextContent("Altopuntaje 5 de 100");
    expect(resultado).toHaveTextContent("La evaluación se puede calcular, pero no guardar en una ficha.");
    expect(within(resultado).queryByRole("button", { name: "Guardar evaluación" })).not.toBeInTheDocument();
    vi.mocked(useCanWrite).mockReturnValue({ canWrite: true, reason: null });
  });

  it("crea el arrendatario sin salir de la página y lo deja elegido para guardar", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Evaluar" }));
    const resultado = screen.getByRole("region", { name: "Resultado" });
    await user.click(within(resultado).getByRole("button", { name: "Crear arrendatario" }));

    const persona = screen.getByRole("dialog", { name: "Nuevo arrendatario" });
    await user.type(within(persona).getByLabelText("Nombre"), "Ana Luisa");
    await user.type(within(persona).getByLabelText("Apellidos"), "Cortés Peña");
    await user.type(within(persona).getByLabelText("RUT"), "103456789");
    await user.type(within(persona).getByLabelText("Email"), "ana@ejemplo.cl");
    await user.type(within(persona).getByLabelText("Teléfono"), "+56 9 5678 9123");
    await user.selectOptions(within(persona).getByLabelText("Banco"), "2");
    await user.selectOptions(within(persona).getByLabelText("Tipo de cuenta"), "2");
    await user.type(within(persona).getByLabelText("Número de cuenta"), "123456");
    await user.click(within(persona).getByRole("button", { name: "Crear" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // La evaluación sigue a la vista y el nuevo queda elegido.
    expect(resultado).toHaveTextContent("Altopuntaje 5 de 100");
    expect(within(resultado).getByRole("combobox", { name: "Arrendatario" })).toHaveValue("Ana Luisa Cortés Peña · 10.345.678-9");
    await user.click(within(resultado).getByRole("button", { name: "Guardar evaluación" }));
    expect(save.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ person: uid(77), rental: null }));
  });
});

describe("RF09 Riesgo en las fichas", () => {
  const assessment = (overrides: Partial<RiskAssessment>): RiskAssessment => ({
    id: uid(1),
    person: uid(1),
    person_detail: { id: uid(1), full_name: "Camila Rojas" },
    rental: uid(31),
    inputs: options.presets.riesgoso,
    score: 5.2,
    probability: 0.95,
    level: "Alto",
    rent_to_income: 0.41,
    factors: [{ severity: "high", message: "Carga financiera crítica." }],
    recommendation: "",
    model_version: "LightGBM Classifier 3d1bb9b61f74",
    created_at: "2026-11-01T12:00:00-03:00",
    created_by: uid(1),
    ...overrides,
  });
  const renderSection = (props: { rentalId?: string | null; personId: string | null }) =>
    render(
      <MemoryRouter>
        <RiskSection {...props} />
      </MemoryRouter>,
    );

  it("muestra la evaluación del contrato", () => {
    vi.mocked(useRiskAssessments).mockImplementation((({ rental }: { rental?: number | null }) => ({
      data: rental ? [assessment({})] : [],
      isLoading: false,
      isSuccess: true,
    })) as never);
    renderSection({ rentalId: uid(31), personId: uid(1) });
    expect(screen.getByRole("region", { name: "Riesgo de atraso" })).toHaveTextContent("Altopuntaje 5 de 100");
    expect(screen.getByText(/Evaluado el 1 nov 2026 con el modelo/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Evaluar de nuevo" })).toHaveAttribute("href", `/dashboard/riesgo?arrendatario=${uid(1)}`);
  });

  it("sin evaluación del contrato usa la última del arrendatario", () => {
    vi.mocked(useRiskAssessments).mockImplementation((({
      rental,
      person,
    }: {
      rental?: number | null;
      person?: number | null;
    }) => ({
      data: rental ? [] : person ? [assessment({ rental: null, level: "Medio", score: 55 })] : undefined,
      isLoading: false,
      isSuccess: true,
    })) as never);
    renderSection({ rentalId: uid(31), personId: uid(1) });
    expect(screen.getByRole("region", { name: "Riesgo de atraso" })).toHaveTextContent("Mediopuntaje 55 de 100");
    expect(screen.getByText(/antes de este contrato/)).toBeInTheDocument();
  });

  it("sin evaluaciones invita a evaluar", () => {
    vi.mocked(useRiskAssessments).mockReturnValue({ data: [], isLoading: false, isSuccess: true } as never);
    renderSection({ personId: uid(1) });
    expect(screen.getByText("Sin evaluación guardada.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Evaluar riesgo" })).toHaveAttribute("href", `/dashboard/riesgo?arrendatario=${uid(1)}`);
  });
});

describe("RF09 Riesgo según el plan", () => {
  it("sin Riesgo en el plan, la página lo explica y la ficha no muestra la sección", () => {
    vi.clearAllMocks();
    const organization = makeOrganizationSummary({
      kind: "natural",
      features: { risk: false },
      subscription: { ...makeOrganizationSummary().subscription!, plan: { code: "independiente", name: "Independiente", includes_risk: false, price_uf: null } },
    });
    vi.mocked(useMe).mockReturnValue({ data: makeProfile({ organization }) } as never);
    vi.mocked(useHasRisk).mockReturnValue(false);
    renderPage();
    expect(screen.getByText(/Riesgo no está incluido en tu plan Independiente/)).toBeInTheDocument();
    expect(useScoringOptions).not.toHaveBeenCalled();

    render(<RiskSection personId={uid(1)} />);
    expect(screen.queryByText("Sin evaluación guardada.")).not.toBeInTheDocument();
  });
});
