import { useQuery } from "@tanstack/react-query";
import { api } from "../utils/api";
import type { ISODate, UfValue } from "../types/api";

/** UF exacta de un día que ya pasó o de hoy (GET api/uf/?date=); con null no consulta. */
export function useUfOn(day: ISODate | null) {
  return useQuery({
    queryKey: ["uf", day],
    queryFn: async () => (await api.get<UfValue>("api/uf/", { params: { date: day } })).data,
    enabled: day != null,
    // Una UF publicada no cambia; si no se pudo obtener, se vuelve a pedir la próxima vez.
    staleTime: (query) => (query.state.data?.value ? Infinity : 0),
    retry: false,
  });
}
