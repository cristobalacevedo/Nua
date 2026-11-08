import { useQuery } from "@tanstack/react-query";
import { api } from "../utils/api";
import type { Paginated, Payment, Rental } from "../types/api";

/** Un contrato (GET api/rentals/:id/). */
export function useRental(id: number | null) {
  return useQuery({
    queryKey: ["rentals", id],
    queryFn: async () => (await api.get<Rental>(`api/rentals/${id}/`)).data,
    enabled: id != null,
  });
}

/** Todas las cuotas de un contrato, de la primera a la última (un contrato no pasa de 1000 meses). */
export function useRentalPayments(rentalId: number | null) {
  return useQuery({
    queryKey: ["payments", { rental: rentalId }],
    queryFn: async () =>
      (
        await api.get<Paginated<Payment>>("api/payments/", {
          params: { rental: rentalId, page_size: 1000 },
        })
      ).data.results,
    enabled: rentalId != null,
  });
}
