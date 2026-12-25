import type { MatchRule, MovementStatus, ReconciliationInstallment } from "../types/api";
import { formatAddress, formatMoney } from "./formatters";
import { monthNameFromISO } from "./dates";

/** Textos de la conciliación por cartola (RF07). */

export const RULE_LABEL: Record<MatchRule, string> = {
  code: "por código de pago",
  rut: "por RUT del arrendatario",
  amount: "por monto y fecha",
  manual: "asignado a mano",
};

export const STATUS_LABEL: Record<MovementStatus, string> = {
  suggested: "Por confirmar",
  unmatched: "Sin coincidencia",
  reconciled: "Conciliados",
  discarded: "Descartados",
};

export const STATUSES: MovementStatus[] = ["suggested", "unmatched", "reconciled", "discarded"];

/** "Cuota de enero 2027" */
export const installmentLabel = (installment: Pick<ReconciliationInstallment, "due_date">): string =>
  `Cuota de ${monthNameFromISO(installment.due_date)} ${installment.due_date.slice(0, 4)}`;

/** "Camila Rojas · Av. Italia 1420, depto 52" */
export const installmentPlace = (installment: ReconciliationInstallment): string =>
  `${installment.tenant.full_name} · ${formatAddress(installment.property)}`;

/** "Cuotas de enero y febrero 2027" o "Cuota de enero 2027" para una sugerencia de una o varias cuotas. */
export const installmentsLabel = (installments: Pick<ReconciliationInstallment, "due_date">[]): string => {
  if (installments.length === 1) return installmentLabel(installments[0]);
  const months = installments.map((i) => monthNameFromISO(i.due_date));
  const last = installments[installments.length - 1].due_date.slice(0, 4);
  return `Cuotas de ${months.slice(0, -1).join(", ")} y ${months[months.length - 1]} ${last}`;
};

/** Extensiones aceptadas (el backend revisa también el contenido). */
export const STATEMENT_ACCEPT = ".pdf,.xlsx,.csv";
export const STATEMENT_MAX_MB = 5;

export function statementFileProblem(file: File | null): string | null {
  if (!file) return "Elige el archivo de la cartola.";
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls")) return "El formato .xls antiguo no se acepta: guarda la cartola como .xlsx o .csv, o súbela en .pdf.";
  if (!STATEMENT_ACCEPT.split(",").some((extension) => name.endsWith(extension))) return "La cartola debe ser un archivo .pdf, .xlsx o .csv.";
  if (file.size > STATEMENT_MAX_MB * 1024 * 1024) return `La cartola pesa más de ${STATEMENT_MAX_MB} MB.`;
  if (file.size === 0) return "El archivo está vacío.";
  return null;
}

/** " · incluye $20.000 de multa" si el abono trae la multa por atraso; "" si no. */
export const feeNote = (installments: Pick<ReconciliationInstallment, "late_fee">[]): string => {
  const fees = installments.reduce((sum, i) => sum + i.late_fee, 0);
  return fees ? ` · incluye ${formatMoney(fees)} de multa` : "";
};
