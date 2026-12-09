import { describe, it, expect } from "vitest";
import schema from "@backend/openapi.json";
import type { ScoringInput, ScoringResult } from "../services/scoringService";
import { makePayment, makeRental } from "../test/fixtures";

// Contrato con la API (anexos/plan-pruebas-automatizadas.md, sección 5.2): el esquema OpenAPI versionado en
// backend/openapi.json (backend/core/tests_schema.py falla si queda desactualizado). Los datos de prueba que
// usan las pruebas de las páginas y los tipos del riesgo no pueden nombrar campos que la API no tiene: si un
// campo se renombra o se quita en el backend, estas pruebas lo dicen antes que la pantalla.

type Component = { properties?: Record<string, unknown>; required?: string[] };
const components = (schema as unknown as { components: { schemas: Record<string, Component> } }).components.schemas;
const fieldsOf = (name: string) => Object.keys(components[name]?.properties ?? {});

// Muestras completas: `satisfies Required<…>` obliga a que tengan todos los campos del tipo.
const scoringInput = {
  comuna: "Providencia",
  region: "Región Metropolitana de Santiago",
  tipo_propiedad: "Departamento",
  monto_arriendo_clp: 450000,
  sueldo_liquido_clp: 1500000,
  duracion_meses: 12,
  edad_arrendatario: 35,
  antiguedad_laboral_meses: 24,
  morosidad_previa_dicom: 0,
  atrasos_ultimos_6m: 0,
  dias_atraso_promedio: 0,
} satisfies Required<ScoringInput>;

const scoringResult = {
  risk_score: 80,
  delinquency_probability: 0.2,
  delinquency_percentage: 20,
  risk_level: "Bajo",
  risk_color: "success",
  is_high_risk: false,
  ratio_arriendo_sueldo: 0.3,
  ratio_percentage: 30,
  risk_factors: [],
  recommendation: "-",
  evaluated_features: { ...scoringInput, region: "RM", morosidad_previa_dicom: false },
} satisfies Required<ScoringResult>;

describe("RF05 RF07 RF09 contrato con el esquema de la API", () => {
  it("el esquema trae los recursos que usa la app", () => {
    for (const name of ["Rental", "Payment", "Property", "Person", "Expense", "RiskAssessment", "User", "ScoringInput", "ScoringOutput"]) {
      expect(fieldsOf(name), name).not.toHaveLength(0);
    }
  });

  it("las variables del riesgo que envía el frontend son las del modelo", () => {
    expect(Object.keys(scoringInput).sort()).toEqual(fieldsOf("ScoringInput").sort());
  });

  it("el resultado del riesgo que lee el frontend existe en la respuesta", () => {
    const missing = Object.keys(scoringResult).filter((key) => !fieldsOf("ScoringOutput").includes(key));
    expect(missing).toEqual([]);
  });

  it.each([
    ["Rental", makeRental()],
    ["Payment", makePayment()],
  ] as const)("los datos de prueba de %s solo usan campos de la API", (name, sample) => {
    const unknown = Object.keys(sample).filter((key) => !fieldsOf(name).includes(key));
    expect(unknown).toEqual([]);
  });
});
