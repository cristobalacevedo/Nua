import React from "react";
import { Money, cn, linkClasses } from "../ui";
import { formatDayMonth, formatShortDate } from "../../utils/dates";
import { formatAddress } from "../../utils/formatters";
import type { Movement, PublicId } from "../../types/api";

const TITLE: Record<Movement["type"], string> = {
  payment: "Pago de arriendo",
  expense: "Gasto",
  rental: "Contrato firmado",
};

function detail(movement: Movement): string {
  const place = formatAddress(movement.property);
  switch (movement.type) {
    case "payment":
      return [place, movement.tenant.full_name, movement.payment_method.toLowerCase()].filter(Boolean).join(" · ");
    case "expense":
      return `${movement.description} · ${place}`;
    case "rental":
      return `${place} · ${movement.tenant.full_name} · ${movement.duration_months} meses desde el ${formatDayMonth(movement.start_date)}`;
  }
}

/** Pagos, gastos y contratos del mes, del más reciente al más antiguo. */
export function MovementList({ movements, onOpenRental }: { movements: Movement[]; onOpenRental: (id: PublicId) => void }) {
  if (!movements.length) return <p className="mt-4 text-sm text-tinta-3">Todavía no hay movimientos este mes.</p>;
  return (
    <ol className="mt-1 text-sm">
      {movements.map((movement, i) => (
        <li key={i} className="grid grid-cols-[3.75rem_1fr_auto] gap-x-4 border-b border-linea-2 py-3 last:border-b-0">
          <span className="cifra text-tinta-3">{formatShortDate(movement.date)}</span>
          <div className="min-w-0">
            <p>
              {movement.type === "expense" ? (
                TITLE.expense
              ) : (
                <button type="button" className={cn(linkClasses, "tactil text-left")} onClick={() => onOpenRental(movement.rental_id)}>
                  {TITLE[movement.type]}
                </button>
              )}
            </p>
            <p className="mt-0.5 text-xs text-tinta-3">{detail(movement)}</p>
          </div>
          <span className="text-right">
            {movement.type === "payment" ? (
              <Money amount={movement.amount} signed />
            ) : movement.type === "expense" ? (
              <Money amount={-movement.amount} />
            ) : (
              <span className="text-tinta-3">—</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}
