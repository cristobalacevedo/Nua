import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "../utils/api";
import type { DashboardStats, UfValue } from "../types/api";

/**
 * Resumen del mes (GET api/dashboard-stats/), de toda la cartera visible o de un corredor a cargo
 * (?agent=ID). Registrar un pago o un gasto debe invalidar ["dashboard"].
 */
export function useDashboard(agent = "") {
  return useQuery({
    queryKey: ["dashboard", agent],
    queryFn: async () => (await api.get<DashboardStats>("api/dashboard-stats/", { params: { agent: agent || undefined } })).data,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

/** UF de hoy para la cabecera (GET api/uf/). El backend la guarda en caché por un día. */
export function useUf() {
  return useQuery({
    queryKey: ["uf"],
    queryFn: async () => (await api.get<UfValue>("api/uf/")).data,
    staleTime: 60 * 60_000,
    retry: false,
  });
}
