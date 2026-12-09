import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { RiskPanel, contractScoringInput } from "./RiskPanel";
import { usePredict, useSaveAssessment, useScoringOptions } from "../../hooks/useRisk";
import type { Property, ScoringOptions } from "../../types/api";

// DEF-07: "Evaluar con IA" del contrato nuevo evaluaba con datos inventados. El panel debe partir con los datos
// del contrato (monto, duración y la comuna y el tipo de la propiedad) y enviar lo que muestra el formulario.

vi.mock("../../hooks/useRisk", () => ({
  useScoringOptions: vi.fn(),
  usePredict: vi.fn(),
  useSaveAssessment: vi.fn(),
}));

const RM = "Región Metropolitana de Santiago";
const regions = [
  { id: 13, name: RM, comunas: ["Providencia", "Santiago", "Ñuñoa"] },
  { id: 5, name: "Región de Valparaíso", comunas: ["Viña del Mar"] },
];
const options = {
  regiones: regions,
  comunas: ["Providencia", "Santiago", "Ñuñoa", "Viña del Mar"],
  tipos_propiedad: ["Departamento", "Casa"],
  comuna_region_map: {},
  presets: {},
} as unknown as ScoringOptions;
const property = { town_name: "viña del mar", property_type_name: "Casa con patio" } as Property;
const predict = { mutateAsync: vi.fn(() => new Promise(() => {})), isPending: false };

describe("RF09 Riesgo desde el contrato nuevo (DEF-07)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useScoringOptions).mockReturnValue({ data: options, isLoading: false, isError: false } as never);
    vi.mocked(usePredict).mockReturnValue(predict as never);
    vi.mocked(useSaveAssessment).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never);
  });

  it("toma del contrato el monto, la duración y la comuna y el tipo de la propiedad (DEF-07)", () => {
    expect(contractScoringInput({ property, rent: 540000, durationMonths: 24 }, regions)).toEqual({
      values: {
        duracion_meses: 24,
        monto_arriendo_clp: 540000,
        region: "Región de Valparaíso",
        comuna: "Viña del Mar",
        tipo_propiedad: "Casa",
      },
      comunaMissing: false,
    });
    // Una comuna que el modelo no conoce se avisa; no se reemplaza por otra.
    const unknown = contractScoringInput({ property: { ...property, town_name: "Isla de Pascua" }, rent: null, durationMonths: 12 }, regions);
    expect(unknown).toEqual({ values: { duracion_meses: 12, tipo_propiedad: "Casa" }, comunaMissing: true });
  });

  it("evalúa con los datos del contrato y lo que se escribe del postulante (DEF-07)", async () => {
    render(<RiskPanel open onClose={() => {}} tenant={null} property={property} rent={540000} durationMonths={24} />);
    expect(screen.getByLabelText("Comuna")).toHaveValue("Viña del Mar");
    expect(screen.getByLabelText("Arriendo mensual")).toHaveValue("$540.000");

    await userEvent.type(screen.getByLabelText("Sueldo líquido"), "1800000");
    await userEvent.click(screen.getByRole("button", { name: "Evaluar" }));
    expect(predict.mutateAsync).toHaveBeenCalledWith({
      region: "Región de Valparaíso",
      comuna: "Viña del Mar",
      tipo_propiedad: "Casa",
      monto_arriendo_clp: 540000,
      sueldo_liquido_clp: 1800000,
      duracion_meses: 24,
      edad_arrendatario: 30,
      antiguedad_laboral_meses: 12,
      morosidad_previa_dicom: 0,
      atrasos_ultimos_6m: 0,
      dias_atraso_promedio: 0,
    });
  });

  it("sin sueldo no evalúa con un valor inventado (DEF-07)", async () => {
    render(<RiskPanel open onClose={() => {}} tenant={null} property={property} rent={540000} durationMonths={24} />);
    await userEvent.click(screen.getByRole("button", { name: "Evaluar" }));
    expect(screen.getByText("Falta el arriendo o el sueldo.")).toBeInTheDocument();
    expect(predict.mutateAsync).not.toHaveBeenCalled();
  });
});
