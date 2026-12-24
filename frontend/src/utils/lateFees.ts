import type { ISODate, LateFeeClause, Rental } from "../types/api";
import { daysBetween } from "./dates";
import { formatMoney } from "./formatters";

/** Días de atraso que se cobran: los que pasan de los días de gracia. */
export const chargedDays = (clause: LateFeeClause, due: ISODate, paid: ISODate): number =>
  Math.max(0, daysBetween(due, paid) - clause.grace_days);

/**
 * Pesos de multa de una cuota según la cláusula del contrato. Misma regla que late_fee del backend
 * (properties/late_fees.py); las dos se prueban con testdata/multas.json. Nunca pasa del monto de la cuota.
 */
export function lateFee(clause: LateFeeClause | null | undefined, due: ISODate, paid: ISODate, amount: number): number {
  if (!clause) return 0;
  const days = chargedDays(clause, due, paid);
  if (!days) return 0;
  // El porcentaje tiene dos decimales: en centésimas la cuenta es de enteros y no arrastra el error del binario.
  const fee =
    clause.type === "daily" ? Math.round((amount * Math.round(Number(clause.value) * 100) * days) / 10_000) : Math.round(Number(clause.value));
  return Math.min(fee, amount);
}

/** La cláusula en palabras: "0,5 % del arriendo por día de atraso, con 5 días de gracia". */
export function clauseText({ type, value, grace_days }: LateFeeClause): string {
  const text =
    type === "daily"
      ? `${Number(value).toLocaleString("es-CL", { maximumFractionDigits: 2 })} % del arriendo por día de atraso`
      : `${formatMoney(Number(value))} por cuota atrasada`;
  return grace_days ? `${text}, con ${grace_days} ${grace_days === 1 ? "día" : "días"} de gracia` : text;
}

/** La cláusula de un contrato; null si no se pactó multa. */
export const rentalClause = (
  rental: Pick<Rental, "late_fee_type" | "late_fee_value" | "late_fee_grace_days">,
): LateFeeClause | null =>
  rental.late_fee_type && rental.late_fee_value
    ? { type: rental.late_fee_type, value: rental.late_fee_value, grace_days: rental.late_fee_grace_days }
    : null;
