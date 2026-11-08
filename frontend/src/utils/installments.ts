import type { ISODate } from "../types/api";

/**
 * Estado de una cuota respecto de hoy, con las marcas del Libro:
 * - "ok": pagada en o antes del vencimiento.
 * - "late": pagada después del vencimiento.
 * - "overdue": impaga y ya vencida.
 * - "pending": impaga y por vencer (incluye la que vence hoy).
 * - "none": mes sin contrato (para completar grillas).
 */
export type InstallmentStatus = "ok" | "late" | "overdue" | "pending" | "none";

export const INSTALLMENT_STATUS_LABEL: Record<InstallmentStatus, string> = {
  ok: "pagada a tiempo",
  late: "pagada con atraso",
  overdue: "impaga",
  pending: "por vencer",
  none: "sin contrato",
};

/** Calcula el estado de una cuota (Payment) con el "hoy" de la zona del usuario. */
export const paymentStatus = (
  payment: { due_date: ISODate; payment_date: ISODate | null },
  todayISO: ISODate,
): InstallmentStatus => {
  if (payment.payment_date) return payment.payment_date > payment.due_date ? "late" : "ok";
  return payment.due_date < todayISO ? "overdue" : "pending";
};
