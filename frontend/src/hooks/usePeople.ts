import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../utils/api";
import type { Paginated, PeopleSummary, Person, PublicId, Rental } from "../types/api";

/** Propietarios o arrendatarios: cada uno tiene su endpoint, que fija el tipo. */
export type PersonKind = "propietarios" | "arrendatarios";

export const PEOPLE_ENDPOINT: Record<PersonKind, string> = {
  propietarios: "api/landlords/",
  arrendatarios: "api/tenants/",
};

export const PEOPLE_PAGE_SIZE = 25;

/** Una página del directorio, con el resumen de cada persona (B5). */
export function usePeople({ kind, search, page }: { kind: PersonKind; search: string; page: number }) {
  return useQuery({
    queryKey: ["people", kind, "list", { search, page }],
    queryFn: async () =>
      (
        await api.get<Paginated<Person>>(PEOPLE_ENDPOINT[kind], {
          params: { search: search || undefined, page, page_size: PEOPLE_PAGE_SIZE },
        })
      ).data,
    placeholderData: keepPreviousData,
  });
}

/** Cuántos propietarios y arrendatarios hay (GET api/people/summary/). */
export function usePeopleSummary() {
  return useQuery({
    queryKey: ["people", "summary"],
    queryFn: async () => (await api.get<PeopleSummary>("api/people/summary/")).data,
  });
}

export function usePerson(kind: PersonKind, id: PublicId | null) {
  return useQuery({
    queryKey: ["people", kind, "detail", id],
    queryFn: async () => (await api.get<Person>(`${PEOPLE_ENDPOINT[kind]}${id}/`)).data,
    enabled: id != null,
  });
}

/** Contratos de un arrendatario (ficha), del más reciente al más antiguo. */
export function useTenantRentals(tenantId: PublicId | null) {
  return useQuery({
    queryKey: ["rentals", "tenant", tenantId],
    queryFn: async () =>
      (
        await api.get<Paginated<Rental>>("api/rentals/", {
          params: { tenant: tenantId, ordering: "-created_at", page_size: 1000 },
        })
      ).data.results,
    enabled: tenantId != null,
  });
}

export interface PersonPayload {
  name: string;
  surname: string;
  rut: string;
  email: string;
  phone: string;
  bank: number;
  bank_account_type: number;
  account_num: string;
}

/** Crear, editar y eliminar personas; refresca el directorio y las listas que las usan. */
export function usePersonActions(kind: PersonKind) {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all(
      [["people"], ["landlords-all"], ["tenants-all"], ["properties"], ["rentals"]].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
  const endpoint = PEOPLE_ENDPOINT[kind];
  const create = useMutation({
    mutationFn: async (data: PersonPayload) => (await api.post<Person>(endpoint, data)).data,
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: async ({ id, data }: { id: PublicId; data: Partial<PersonPayload> }) =>
      (await api.patch<Person>(`${endpoint}${id}/`, data)).data,
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: PublicId) => {
      await api.delete(`${endpoint}${id}/`);
    },
    // La ficha de la persona eliminada sale del caché: si se volviera a pedir, sería un 404.
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: ["people", kind, "detail", id] });
      return refresh();
    },
  });
  return { create, update, remove };
}
