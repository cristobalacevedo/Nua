import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../utils/api";
import type { Paginated, Payment, PaymentMethod, PublicId } from "../types/api";

/** Cuotas vigentes que vencen en un mes (?month=AAAA-MM, B1), de la que vence primero a la última. */
export function useMonthPayments(month: string) {
  return useQuery({
    queryKey: ["payments", "month", month],
    queryFn: async () =>
      (await api.get<Paginated<Payment>>("api/payments/", { params: { month, in_force: true, page_size: 1000 } })).data.results,
  });
}

/** Todas las cuotas de un contrato, incluidas las sin efecto si se finalizó. */
export function useRentalPayments(rentalId: PublicId | null) {
  return useQuery({
    queryKey: ["payments", "rental", rentalId],
    queryFn: async () =>
      (await api.get<Paginated<Payment>>("api/payments/", { params: { rental: rentalId, page_size: 1000 } })).data.results,
    enabled: rentalId != null,
  });
}

/** Registra el pago de una cuota: fecha, método y si se cobra la multa por atraso. El monto no se edita. */
export function useRegisterPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payment_date,
      payment_method,
      charge_late_fee,
    }: {
      id: PublicId;
      payment_date: string;
      payment_method: PaymentMethod;
      /** Solo si la cuota tiene multa. */
      charge_late_fee?: boolean;
    }) => (await api.patch<Payment>(`api/payments/${id}/`, { payment_date, payment_method, charge_late_fee })).data,
    onSuccess: () =>
      Promise.all([["payments"], ["rentals"], ["dashboard"]].map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });
}
