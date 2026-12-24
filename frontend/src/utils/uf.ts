import type { DecimalString, ISODate } from "../types/api";

/**
 * Pesos de un monto en UF, al entero más cercano: igual que to_clp del backend (testdata/uf.json). Los dos
 * valores tienen dos decimales, así que se multiplican en centésimas para no arrastrar el error del binario.
 */
export const ufToClp = (uf: number | string, value: number | string): number =>
  Math.round((Math.round(Number(uf) * 100) * Math.round(Number(value) * 100)) / 10_000);

/** "$41.622,24": el valor de la UF, que lleva centavos. */
export const formatUfPrice = (value: number | string): string =>
  `$${Number(value).toLocaleString("es-CL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

interface UfInstallment {
  due_date: ISODate;
  amount: number;
  amount_uf: DecimalString | null;
}

/** La cuota está en UF y ese día todavía no vence: se cobra con la UF de ese día y no con la del vencimiento. */
export const isEarlyUfPayment = (item: Pick<UfInstallment, "due_date" | "amount_uf">, day: ISODate): boolean =>
  item.amount_uf != null && day < item.due_date;

/**
 * Pesos que se pagan por una cuota el día `day` (misma regla que properties/uf_canon.py): su monto o, si se
 * adelanta una en UF, su valor a la UF de ese día. null si hace falta esa UF y no se tiene.
 */
export function amountOn(item: UfInstallment, day: ISODate, ufOfDay: number | null | undefined): number | null {
  if (!isEarlyUfPayment(item, day)) return item.amount;
  return ufOfDay ? ufToClp(item.amount_uf!, ufOfDay) : null;
}
