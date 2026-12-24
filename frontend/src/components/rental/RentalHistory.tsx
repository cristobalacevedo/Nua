import React, { useState } from "react";
import { Alert, LoadingBlock, cn, linkClasses } from "../ui";
import { useMe } from "../../hooks/useMe";
import { useRentalHistory } from "../../hooks/useRental";
import { DEFAULT_TIMEZONE, formatMediumDate, toLocalISODate } from "../../utils/dates";
import type { PublicId } from "../../types/api";

const FIRST = 5;

/**
 * Historial del contrato (RF11): quién lo creó, finalizó o reactivó y qué pasó con sus pagos, del más
 * reciente al más antiguo. Sale del registro de auditoría, que la app no puede modificar.
 */
export function RentalHistory({ rentalId }: { rentalId: PublicId }) {
  const history = useRentalHistory(rentalId);
  const zone = useMe().data?.timezone || DEFAULT_TIMEZONE;
  const [all, setAll] = useState(false);
  const events = history.data ?? [];
  const visible = all ? events : events.slice(0, FIRST);

  return (
    <section aria-labelledby="t-historial">
      <h3 id="t-historial" className="mt-10 text-lg font-medium">
        Historial
      </h3>
      {history.isLoading ? (
        <LoadingBlock />
      ) : history.isError ? (
        <Alert severity="error" className="mt-3">
          No se pudo cargar el historial. Intenta de nuevo en unos segundos.
        </Alert>
      ) : (
        <ol className="mt-2 text-sm">
          {visible.map((event) => (
            <li key={event.id} className="grid gap-x-4 border-b border-linea-2 py-2.5 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
              <span className="cifra text-tinta-3">{formatMediumDate(toLocalISODate(new Date(event.date), zone))}</span>
              <span className="min-w-0 break-words">
                {event.title}
                {event.detail || event.user ? (
                  <span className="mt-0.5 block text-xs text-tinta-3">
                    {[event.detail, event.user].filter(Boolean).join(" · ")}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      )}
      {!all && events.length > FIRST ? (
        <button type="button" className={cn(linkClasses, "tactil mt-3 text-sm")} onClick={() => setAll(true)}>
          Ver todo el historial ({events.length})
        </button>
      ) : null}
    </section>
  );
}
