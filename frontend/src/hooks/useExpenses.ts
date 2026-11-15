import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../utils/api";
import type { Expense, ExpenseCategory, Paginated, PublicId } from "../types/api";

/**
 * Gastos de un período (B6: ?date__gte=&date__lte=), del más reciente al más antiguo. Se traen
 * todos para agrupar por mes, categoría y propiedad en el cliente (el volumen es bajo).
 */
export function useExpenses({ from, to }: { from: string | null; to: string }) {
  return useQuery({
    queryKey: ["expenses", "period", { from, to }],
    queryFn: async () =>
      (
        await api.get<Paginated<Expense>>("api/expenses/", {
          params: { date__gte: from ?? undefined, date__lte: to, page_size: 1000 },
        })
      ).data.results,
    placeholderData: keepPreviousData,
  });
}

export function useExpense(id: PublicId | null) {
  return useQuery({
    queryKey: ["expenses", "detail", id],
    queryFn: async () => (await api.get<Expense>(`api/expenses/${id}/`)).data,
    enabled: id != null,
  });
}

export interface NewExpense {
  property: PublicId;
  category: ExpenseCategory;
  amount: number;
  description: string;
  date: string;
  invoice?: File | null;
}

/** Registrar (con la boleta como multipart) y eliminar gastos; refresca Gastos, fichas y Resumen. */
export function useExpenseActions() {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([["expenses"], ["dashboard"], ["properties"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  const create = useMutation({
    mutationFn: async ({ invoice, ...data }: NewExpense) => {
      const form = new FormData();
      Object.entries(data).forEach(([key, value]) => form.append(key, String(value)));
      if (invoice) form.append("invoice_image", invoice);
      return (await api.post<Expense>("api/expenses/", form)).data;
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: PublicId) => {
      await api.delete(`api/expenses/${id}/`);
    },
    // La ficha de lo eliminado sale del caché: si se volviera a pedir, sería un 404.
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: ["expenses", "detail", id] });
      return refresh();
    },
  });
  return { create, remove };
}
