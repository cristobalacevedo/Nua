import React from "react";
import { cn } from "./cn";
import { INSTALLMENT_STATUS_LABEL, type InstallmentStatus } from "../../utils/installments";

/*
 * Grilla de cuotas de un contrato: un cuadrado por cuota.
 * A tiempo = relleno tinta; con atraso = relleno ladrillo; impaga = borde ladrillo;
 * por vencer = borde fino; sin contrato = raya corta.
 */

const MARK: Record<Exclude<InstallmentStatus, "none" | "voided">, string> = {
  ok: "bg-tinta-2",
  late: "bg-ladrillo",
  overdue: "border-[1.5px] border-ladrillo",
  pending: "border border-tinta-3",
};

const SIZE = { xs: "h-2 w-2", sm: "h-2.5 w-2.5", md: "h-3.5 w-3.5" } as const;

export function InstallmentMark({
  status,
  size = "md",
  className,
}: {
  status: InstallmentStatus;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  // Sin contrato y sin efecto se dibujan igual: una raya corta, no se cobran.
  if (status === "none" || status === "voided") {
    return (
      <span className={cn("flex items-center justify-center", SIZE[size], className)} aria-hidden="true">
        <span className="h-px w-2/3 bg-linea" />
      </span>
    );
  }
  return <span className={cn(SIZE[size], MARK[status], className)} aria-hidden="true" />;
}

export interface InstallmentItem {
  key: React.Key;
  status: InstallmentStatus;
  /** Texto bajo la marca, p. ej. el mes ("Abr"). */
  label?: React.ReactNode;
  /** Descripción para lectores de pantalla y tooltip, p. ej. "Cuota 3, 3 jun 2026". */
  description: string;
}

interface InstallmentGridProps {
  items: InstallmentItem[];
  columns?: number;
  size?: keyof typeof SIZE;
  className?: string;
  "aria-label"?: string;
}

export function InstallmentGrid({ items, columns = 12, size = "md", className, ...aria }: InstallmentGridProps) {
  const withLabels = items.some((i) => i.label);
  return (
    <ol
      aria-label={aria["aria-label"]}
      className={cn("grid", withLabels ? "gap-x-1 gap-y-3" : "gap-[2px]", className)}
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, ${withLabels ? "1fr" : "max-content"}))` }}
    >
      {items.map((item) => {
        const text = `${item.description}: ${INSTALLMENT_STATUS_LABEL[item.status]}`;
        return (
          <li key={item.key} className="flex flex-col items-center gap-1.5" title={text} aria-label={text}>
            <InstallmentMark status={item.status} size={size} />
            {item.label ? (
              <span className="text-[11px] text-tinta-3" aria-hidden="true">
                {item.label}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/** Leyenda de las marcas; `showVoided` agrega "sin efecto" (cuotas de un contrato finalizado). */
export function InstallmentLegend({ className, showVoided }: { className?: string; showVoided?: boolean }) {
  const entries: [InstallmentStatus, string][] = [
    ["ok", "a tiempo"],
    ["late", "con atraso"],
    ["overdue", "impaga"],
    ["pending", "por vencer"],
  ];
  if (showVoided) entries.push(["voided", "sin efecto"]);
  return (
    <div className={cn("flex flex-wrap gap-x-4 gap-y-1 text-xs text-tinta-3", className)} aria-hidden="true">
      {entries.map(([status, text]) => (
        <span key={status} className="flex items-center gap-1.5">
          <InstallmentMark status={status} size="sm" />
          {text}
        </span>
      ))}
    </div>
  );
}
