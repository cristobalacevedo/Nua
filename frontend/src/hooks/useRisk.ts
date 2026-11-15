import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../utils/api";
import { scoringService } from "../services/scoringService";
import type { Paginated, PublicId, RiskAssessment, ScoringInput } from "../types/api";

/** Regiones, comunas y perfiles de ejemplo del modelo (GET api/scoring/options/). */
export function useScoringOptions(enabled = true) {
  return useQuery({ queryKey: ["risk", "options"], queryFn: scoringService.getOptions, staleTime: 60 * 60_000, enabled });
}

/** Evaluar sin guardar (POST api/scoring/predict/). */
export function usePredict() {
  return useMutation({ mutationFn: (input: ScoringInput) => scoringService.predict(input) });
}

/**
 * Evaluaciones guardadas (B7) de un contrato o de una persona, de la más reciente a la más
 * antigua. Con ambos filtros vacíos no consulta.
 */
export function useRiskAssessments({ person, rental }: { person?: PublicId | null; rental?: PublicId | null }) {
  return useQuery({
    queryKey: ["risk", "assessments", { person: person ?? null, rental: rental ?? null }],
    queryFn: async () =>
      (
        await api.get<Paginated<RiskAssessment>>("api/risk-assessments/", {
          params: { person: person ?? undefined, rental: rental ?? undefined, page_size: 5 },
        })
      ).data.results,
    enabled: person != null || rental != null,
  });
}

/** Guardar una evaluación en la ficha de un arrendatario (el backend vuelve a calcular el resultado). */
export function useSaveAssessment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { inputs: ScoringInput; person: PublicId | null; rental?: PublicId | null }) =>
      (await api.post<RiskAssessment>("api/risk-assessments/", data)).data,
    onSuccess: () => Promise.all([["risk"], ["dashboard"]].map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });
}
