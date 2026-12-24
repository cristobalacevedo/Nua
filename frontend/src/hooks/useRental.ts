import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../utils/api";
import type { LateFeeClause, Paginated, PaymentMethod, PublicId, Rental, RentalEvent, RentalSummary } from "../types/api";

/** Filtros de la página Arriendos y su traducción a la API. */
export type RentalFilter = "vigentes" | "terminar" | "finalizados" | "todos";

const FILTER_PARAMS: Record<RentalFilter, Record<string, string | boolean>> = {
  vigentes: { active: true, ordering: "property__street_name" },
  terminar: { status: "ending", ordering: "end_date" },
  finalizados: { active: false, ordering: "-ended_on" },
  todos: { ordering: "property__street_name" },
};

export const RENTALS_PAGE_SIZE = 25;

/** Contratos de una página de la lista, con estado, resumen de cuotas y grilla (B3). */
export function useRentals({ filter, search, page }: { filter: RentalFilter; search: string; page: number }) {
  return useQuery({
    queryKey: ["rentals", "list", { filter, search, page }],
    queryFn: async () =>
      (
        await api.get<Paginated<Rental>>("api/rentals/", {
          params: { ...FILTER_PARAMS[filter], search: search || undefined, page, page_size: RENTALS_PAGE_SIZE },
        })
      ).data,
    placeholderData: keepPreviousData,
  });
}

/** Cantidad y suma mensual por estado (GET api/rentals/summary/), con la misma búsqueda que la lista. */
export function useRentalSummary(search = "") {
  return useQuery({
    queryKey: ["rentals", "summary", search],
    queryFn: async () => (await api.get<RentalSummary>("api/rentals/summary/", { params: { search: search || undefined } })).data,
    placeholderData: keepPreviousData,
  });
}

/** Un contrato (GET api/rentals/:id/), con sus cuotas en `schedule`. */
export function useRental(id: PublicId | null) {
  return useQuery({
    queryKey: ["rentals", "detail", id],
    queryFn: async () => (await api.get<Rental>(`api/rentals/${id}/`)).data,
    enabled: id != null,
  });
}

/** Lo que ha pasado con un contrato y sus cuotas, del más reciente al más antiguo (RF11). */
export function useRentalHistory(id: PublicId) {
  return useQuery({
    queryKey: ["rentals", "history", id],
    queryFn: async () => (await api.get<RentalEvent[]>(`api/rentals/${id}/history/`)).data,
  });
}

export interface NewRental {
  property: PublicId;
  tenant: PublicId;
  is_uf: boolean;
  /** Canon en la moneda del contrato: price_clp o price_uf. */
  price_clp?: number;
  price_uf?: string;
  duration_months: number;
  start_date: string;
  payment_method: PaymentMethod;
  is_prorated: boolean;
  prorated_amount?: number | null;
  prorated_uf?: string | null;
  /** Multa por atraso; sin estos campos, el contrato no la tiene. */
  late_fee_type?: LateFeeClause["type"];
  late_fee_value?: string;
  late_fee_grace_days?: number;
}

/**
 * Crear, finalizar, reactivar y eliminar contratos. Cada cambio refresca contratos, cuotas,
 * el Resumen y las listas de propiedades y arrendatarios (cambia qué está disponible).
 */
export function useRentalActions() {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all(
      [["rentals"], ["payments"], ["dashboard"], ["properties-all"], ["tenants-all"]].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
  const setActive = useMutation({
    mutationFn: async ({ id, active }: { id: PublicId; active: boolean }) =>
      (await api.patch<Rental>(`api/rentals/${id}/`, { active })).data,
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: PublicId) => {
      await api.delete(`api/rentals/${id}/`);
    },
    // La ficha del contrato eliminado sale del caché: si se volviera a pedir, sería un 404.
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: ["rentals", "detail", id] });
      return refresh();
    },
  });
  const create = useMutation({
    mutationFn: async (data: NewRental) => (await api.post<Rental>("api/rentals/", data)).data,
    onSuccess: refresh,
  });
  return { setActive, remove, create };
}
