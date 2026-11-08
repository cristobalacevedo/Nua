import { useQuery } from "@tanstack/react-query";
import { api } from "../utils/api";
import type { DashboardStats, UfValue } from "../types/api";

/** Resumen del mes (GET api/dashboard-stats/). Registrar un pago o un gasto debe invalidar ["dashboard"]. */
export function useDashboard() {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => (await api.get<DashboardStats>("api/dashboard-stats/")).data,
    staleTime: 60_000,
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
