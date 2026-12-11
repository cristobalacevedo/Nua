import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api } from "../utils/api";
import type { BankMovement, BankStatement, MovementStatus, Paginated, PublicId } from "../types/api";

/** Conciliación por cartola (RF07): cartolas subidas, sus abonos y las acciones sobre cada abono. */

export const MOVEMENTS_PAGE_SIZE = 20;

/** Confirmar o deshacer registra o anula pagos: cambian las cuotas, los contratos, el Resumen y las personas. */
const invalidateAll = (queryClient: QueryClient) =>
  Promise.all(
    [["reconciliation"], ["payments"], ["rentals"], ["dashboard"], ["people"]].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );

export function useStatements() {
  return useQuery({
    queryKey: ["reconciliation", "statements"],
    queryFn: async () =>
      (await api.get<Paginated<BankStatement>>("api/bank-statements/", { params: { page_size: 50 } })).data.results,
  });
}

export function useStatement(id: PublicId | null) {
  return useQuery({
    queryKey: ["reconciliation", "statement", id],
    queryFn: async () => (await api.get<BankStatement>(`api/bank-statements/${id}/`)).data,
    enabled: id != null,
  });
}

export function useMovements(statement: PublicId | null, status: MovementStatus, page: number) {
  return useQuery({
    queryKey: ["reconciliation", "movements", statement, status, page],
    queryFn: async () =>
      (
        await api.get<Paginated<BankMovement>>("api/bank-movements/", {
          params: { statement, status, page, page_size: MOVEMENTS_PAGE_SIZE },
        })
      ).data,
    enabled: statement != null,
    placeholderData: keepPreviousData,
  });
}

export function useUploadStatement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return (await api.post<BankStatement>("api/bank-statements/", form)).data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["reconciliation"] }),
  });
}

export function useDeleteStatement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: PublicId) => {
      await api.delete(`api/bank-statements/${id}/`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["reconciliation"] }),
  });
}

export function useConfirmExact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: PublicId) =>
      (await api.post<{ confirmed: number }>(`api/bank-statements/${id}/confirm-exact/`)).data,
    onSuccess: () => invalidateAll(queryClient),
  });
}

export type MovementAction = "confirm" | "discard" | "restore" | "undo";

/** Confirmar (la única sugerencia o las cuotas de `payments`), descartar, restaurar o deshacer un abono. */
export function useMovementAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action, payments }: { id: PublicId; action: MovementAction; payments?: PublicId[] }) =>
      (await api.post<BankMovement>(`api/bank-movements/${id}/${action}/`, payments ? { payments } : {})).data,
    onSuccess: () => invalidateAll(queryClient),
  });
}
