import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../utils/api";
import type { IssuedDocument, Paginated, PublicId, SettlementPreview } from "../types/api";

/** Liquidaciones de un propietario, de la más reciente a la más antigua (también las anuladas). */
export function useSettlements(landlordId: PublicId | null, enabled = true) {
  return useQuery({
    queryKey: ["documents", "settlements", landlordId],
    queryFn: async () =>
      (
        await api.get<Paginated<IssuedDocument>>("api/documents/", {
          params: { kind: "settlement", landlord: landlordId, page_size: 1000 },
        })
      ).data.results,
    enabled: enabled && landlordId != null,
  });
}

/** Cómo quedaría la liquidación de un mes si se emitiera ahora. */
export function useSettlementPreview(landlordId: PublicId | null, month: string) {
  return useQuery({
    queryKey: ["documents", "preview", landlordId, month],
    queryFn: async () =>
      (await api.get<SettlementPreview>("api/documents/preview/", { params: { landlord: landlordId, month } })).data,
    enabled: landlordId != null && Boolean(month),
  });
}

/** Emitir y anular liquidaciones. No se editan ni se eliminan: para corregir una se anula y se emite otra. */
export function useSettlementActions() {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: ["documents"] });
  const issue = useMutation({
    mutationFn: async (data: { landlord: PublicId; month: string }) =>
      (await api.post<IssuedDocument>("api/documents/", data)).data,
    onSuccess,
  });
  const voidOne = useMutation({
    mutationFn: async ({ id, reason }: { id: PublicId; reason: string }) =>
      (await api.post<IssuedDocument>(`api/documents/${id}/void/`, { reason })).data,
    onSuccess,
  });
  return { issue, voidOne };
}
