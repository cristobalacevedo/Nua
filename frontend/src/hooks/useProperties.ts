import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../utils/api";
import type { Expense, Paginated, Property, PropertyImage, PropertySummary, PublicId, Rental } from "../types/api";

export type PropertyFilter = "todas" | "arrendadas" | "disponibles" | "sin-corredor" | "archivadas";

const FILTER_PARAMS: Record<PropertyFilter, Record<string, string | boolean>> = {
  todas: {},
  arrendadas: { available: false },
  disponibles: { available: true },
  "sin-corredor": { agent__isnull: true },
  archivadas: { archived: true },
};

export const PROPERTIES_PAGE_SIZE = 25;

interface ListParams {
  filter: PropertyFilter;
  search: string;
  type: string;
  /** Corredor a cargo (id); vacío, todos. */
  agent?: string;
  page: number;
}

/** Propiedades de una página de la cartera, con contrato vigente y cantidad de contratos (B4). */
export function useProperties({ filter, search, type, agent = "", page }: ListParams) {
  return useQuery({
    queryKey: ["properties", "list", { filter, search, type, agent, page }],
    queryFn: async () =>
      (
        await api.get<Paginated<Property>>("api/properties/", {
          params: {
            ...FILTER_PARAMS[filter],
            search: search || undefined,
            property_type: type || undefined,
            agent: agent || undefined,
            ordering: "street_name",
            page,
            page_size: PROPERTIES_PAGE_SIZE,
          },
        })
      ).data,
    placeholderData: keepPreviousData,
  });
}

/** Cantidad y valor en UF por estado (GET api/properties/summary/), con la misma búsqueda, tipo y corredor. */
export function usePropertySummary({
  search = "",
  type = "",
  agent = "",
}: { search?: string; type?: string; agent?: string } = {}) {
  return useQuery({
    queryKey: ["properties", "summary", { search, type, agent }],
    queryFn: async () =>
      (
        await api.get<PropertySummary>("api/properties/summary/", {
          params: {
            search: search || undefined,
            property_type: type || undefined,
            agent: agent || undefined,
          },
        })
      ).data,
    placeholderData: keepPreviousData,
  });
}

export function useProperty(id: PublicId | null) {
  return useQuery({
    queryKey: ["properties", "detail", id],
    queryFn: async () => (await api.get<Property>(`api/properties/${id}/`)).data,
    enabled: id != null,
  });
}

/** Propiedades de un propietario (ficha de la persona). */
export function useLandlordProperties(landlordId: PublicId | null) {
  return useQuery({
    queryKey: ["properties", "landlord", landlordId],
    queryFn: async () =>
      (
        await api.get<Paginated<Property>>("api/properties/", {
          params: {
            landlord: landlordId,
            ordering: "street_name",
            page_size: 1000,
          },
        })
      ).data.results,
    enabled: landlordId != null,
  });
}

/** Contratos y gastos de una propiedad (ficha). */
export function usePropertyHistory(propertyId: PublicId | null) {
  const rentals = useQuery({
    queryKey: ["rentals", "property", propertyId],
    queryFn: async () =>
      (
        await api.get<Paginated<Rental>>("api/rentals/", {
          params: {
            property: propertyId,
            ordering: "-created_at",
            page_size: 1000,
          },
        })
      ).data.results,
    enabled: propertyId != null,
  });
  const expenses = useQuery({
    queryKey: ["expenses", "property", propertyId],
    queryFn: async () =>
      (
        await api.get<Paginated<Expense>>("api/expenses/", {
          params: { property: propertyId, page_size: 1000 },
        })
      ).data.results,
    enabled: propertyId != null,
  });
  return { rentals, expenses };
}

export type PropertyPayload = Partial<Omit<Property, "id" | "images" | "current_rental" | "rentals_count">>;

/**
 * Crear, editar y eliminar propiedades y sus fotos. Refresca la cartera, el Resumen y las listas
 * que muestran propiedades (contratos, propietarios).
 */
export function usePropertyActions() {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all(
      // El perfil trae el uso del plan (propiedades y almacenamiento): también se refresca.
      [["properties"], ["properties-all"], ["dashboard"], ["people"], ["landlords-all"], ["users"], ["organization"], ["me"]].map(
        (queryKey) => queryClient.invalidateQueries({ queryKey }),
      ),
    );
  const create = useMutation({
    mutationFn: async (data: PropertyPayload) => (await api.post<Property>("api/properties/", data)).data,
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: async ({ id, data }: { id: PublicId; data: PropertyPayload }) =>
      (await api.patch<Property>(`api/properties/${id}/`, data)).data,
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: PublicId) => {
      await api.delete(`api/properties/${id}/`);
    },
    // La ficha de la propiedad eliminada sale del caché: si se volviera a pedir, sería un 404.
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: ["properties", "detail", id] });
      return refresh();
    },
  });
  const addImages = useMutation({
    mutationFn: async ({ propertyId, files }: { propertyId: PublicId; files: File[] }) => {
      const uploaded: PropertyImage[] = [];
      for (const file of files) {
        const form = new FormData();
        form.append("property", String(propertyId));
        form.append("image", file);
        uploaded.push((await api.post<PropertyImage>("api/property-images/", form)).data);
      }
      return uploaded;
    },
    onSuccess: refresh,
  });
  const removeImage = useMutation({
    mutationFn: async (imageId: PublicId) => {
      await api.delete(`api/property-images/${imageId}/`);
    },
    onSuccess: refresh,
  });
  // Archivar y desarchivar (plan de la consola, 4.6): la ficha se actualiza con la respuesta.
  const archive = useMutation({
    mutationFn: async ({ id, reason }: { id: PublicId; reason: string }) =>
      (await api.post<Property>(`api/properties/${id}/archive/`, { reason })).data,
    onSuccess: (property) => {
      queryClient.setQueryData(["properties", "detail", property.id], property);
      return refresh();
    },
  });
  const unarchive = useMutation({
    mutationFn: async (id: PublicId) => (await api.post<Property>(`api/properties/${id}/unarchive/`)).data,
    onSuccess: (property) => {
      queryClient.setQueryData(["properties", "detail", property.id], property);
      return refresh();
    },
  });
  // Reasignar el corredor a cargo de varias propiedades (titular, administradores y supervisores).
  const assignAgent = useMutation({
    mutationFn: async (input: { properties: PublicId[]; agent: PublicId }) =>
      (await api.post<{ updated: number; agent: PublicId }>("api/properties/assign-agent/", input)).data,
    onSuccess: refresh,
  });
  return { create, update, remove, addImages, removeImage, assignAgent, archive, unarchive };
}

/** Todas las propiedades, para elegir una en un formulario (gastos). */
export function usePropertyOptions(enabled = true) {
  return useQuery({
    queryKey: ["properties", "options"],
    queryFn: async () =>
      (
        await api.get<Paginated<Property>>("api/properties/", {
          params: { ordering: "street_name", page_size: 1000 },
        })
      ).data.results,
    enabled,
  });
}
