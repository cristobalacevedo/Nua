import { addMonths } from "./dates";
import type { ExpenseCategory } from "../types/api";

/** Categorías de Expense en el orden del backend; "Impuestos" se muestra como "Contribuciones". */
export const EXPENSE_CATEGORIES: { value: ExpenseCategory; label: string }[] = [
  { value: "Mantenimiento", label: "Mantenimiento" },
  { value: "Reparación", label: "Reparación" },
  { value: "Impuestos", label: "Contribuciones" },
  { value: "Seguros", label: "Seguros" },
  { value: "Otros", label: "Otros" },
];

export const categoryLabel = (value: ExpenseCategory | string) =>
  EXPENSE_CATEGORIES.find((c) => c.value === value)?.label ?? value;

/** Períodos de la página Gastos. */
export type ExpensePeriod = "3m" | "12m" | "anio" | "todo";

export const PERIOD_LABEL: Record<ExpensePeriod, string> = {
  "3m": "Últimos 3 meses",
  "12m": "Últimos 12 meses",
  anio: "Este año",
  todo: "Todo",
};

/** Primer día del período (incluye el mes en curso), o null para "todo". */
export function periodStart(period: ExpensePeriod, today: string): string | null {
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  if (period === "3m") return addMonths(firstOfMonth, -2);
  if (period === "12m") return addMonths(firstOfMonth, -11);
  if (period === "anio") return `${today.slice(0, 4)}-01-01`;
  return null;
}
