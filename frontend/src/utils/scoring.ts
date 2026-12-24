import type { ScoringInput } from "../types/api";

/** Bajo esto el sueldo es un error de tipeo (p. ej. escrito en miles), no un sueldo. */
export const MIN_SALARY_CLP = 100_000;
/** Edad desde la que se puede trabajar en Chile. */
export const MIN_WORKING_AGE = 15;

export type ScoringApplicant = Pick<
  ScoringInput,
  | "monto_arriendo_clp"
  | "sueldo_liquido_clp"
  | "edad_arrendatario"
  | "antiguedad_laboral_meses"
  | "atrasos_ultimos_6m"
  | "dias_atraso_promedio"
>;

/**
 * Primer dato que falta o que no puede ser cierto junto con los demás, o null si se puede evaluar. Mismas
 * reglas que ScoringInputSerializer (testdata/riesgo.json): el modelo entrega un resultado con cualquier cosa.
 */
export function scoringInputError(input: ScoringApplicant): { field: keyof ScoringApplicant; message: string } | null {
  const error = (field: keyof ScoringApplicant, message: string) => ({ field, message });
  if (!input.monto_arriendo_clp) return error("monto_arriendo_clp", "Falta el arriendo mensual.");
  if (!input.sueldo_liquido_clp) return error("sueldo_liquido_clp", "Falta el sueldo líquido.");
  if (input.sueldo_liquido_clp < MIN_SALARY_CLP) {
    return error("sueldo_liquido_clp", "El sueldo líquido debe ser de al menos $100.000: revisa que no le falten ceros.");
  }
  // Una edad fuera de rango la rechaza el servidor con su propio mensaje.
  if (input.edad_arrendatario >= 18 && input.antiguedad_laboral_meses > (input.edad_arrendatario - MIN_WORKING_AGE) * 12) {
    return error("antiguedad_laboral_meses", "Los meses en su empleo no calzan con la edad del postulante.");
  }
  if (input.dias_atraso_promedio > 0 && !input.atrasos_ultimos_6m) {
    return error("dias_atraso_promedio", "Hay días de atraso, pero ninguna cuota con atraso: corrige uno de los dos.");
  }
  if (input.atrasos_ultimos_6m > 0 && !input.dias_atraso_promedio) {
    return error("dias_atraso_promedio", "Hay cuotas con atraso: indica de cuántos días fue en promedio.");
  }
  return null;
}
