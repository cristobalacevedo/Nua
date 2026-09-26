import { api } from "../utils/api";

export interface ScoringInput {
  comuna: string;
  region?: string;
  tipo_propiedad: "Departamento" | "Casa";
  monto_arriendo_clp: number;
  sueldo_liquido_clp: number;
  duracion_meses: number;
  edad_arrendatario: number;
  antiguedad_laboral_meses: number;
  morosidad_previa_dicom: number; // 0 or 1
  atrasos_ultimos_6m: number;
  dias_atraso_promedio: number;
}

export interface RiskFactor {
  severity: "low" | "medium" | "high";
  message: string;
}

export interface ScoringResult {
  risk_score: number;
  delinquency_probability: number;
  delinquency_percentage: number;
  risk_level: "Bajo" | "Medio" | "Alto";
  risk_color: "success" | "warning" | "error";
  is_high_risk: boolean;
  ratio_arriendo_sueldo: number;
  ratio_percentage: number;
  risk_factors: RiskFactor[];
  recommendation: string;
  evaluated_features: {
    comuna: string;
    region: string;
    tipo_propiedad: string;
    monto_arriendo_clp: number;
    sueldo_liquido_clp: number;
    duracion_meses: number;
    edad_arrendatario: number;
    antiguedad_laboral_meses: number;
    morosidad_previa_dicom: boolean;
    atrasos_ultimos_6m: number;
    dias_atraso_promedio: number;
  };
}

export interface PresetProfile extends ScoringInput {
  nombre: string;
}

export interface RegionItem {
  id: number;
  name: string;
  comunas: string[];
}

export interface ScoringOptions {
  regiones: RegionItem[];
  comunas: string[];
  tipos_propiedad: string[];
  comuna_region_map: Record<string, string>;
  presets: Record<string, PresetProfile>;
}

export const scoringService = {
  predict: async (data: ScoringInput): Promise<ScoringResult> => {
    const res = await api.post<ScoringResult>("api/scoring/predict/", data);
    return res.data;
  },

  getOptions: async (): Promise<ScoringOptions> => {
    const res = await api.get<ScoringOptions>("api/scoring/options/");
    return res.data;
  },
};
