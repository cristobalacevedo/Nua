import React from "react";
import { Link } from "react-router-dom";
import { Money, SectionHeader, cn, linkClasses } from "../ui";
import { formatDayMonth, formatShortDate } from "../../utils/dates";
import { formatAddress } from "../../utils/formatters";
import { capitalize, countWords, numberWord, plural } from "../../utils/text";
import type { DashboardPending, PropertyRef, PublicId } from "../../types/api";

interface PendingItem {
  key: string;
  text: React.ReactNode;
  detail?: React.ReactNode;
}

/** Une nodos como en una frase: "a, b y c". */
function joinNodes(nodes: React.ReactNode[]): React.ReactNode {
  return nodes.map((node, i) => (
    <React.Fragment key={i}>
      {i > 0 ? (i === nodes.length - 1 ? " y " : ", ") : null}
      {node}
    </React.Fragment>
  ));
}

/** Arma los pendientes del mes con los datos de `pending` (properties/dashboard.py). */
export function buildPendingItems(pending: DashboardPending, today: string, onOpenRental: (id: PublicId) => void): PendingItem[] {
  // Va dentro de la frase: la capa táctil (`tactil-sobre`) no cambia el alto de la línea.
  const rentalLink = (id: PublicId, place: PropertyRef) => (
    <button type="button" className={cn(linkClasses, "tactil-sobre text-left")} onClick={() => onOpenRental(id)}>
      {place.address}
    </button>
  );
  const items: PendingItem[] = [];

  // Contratos cuyo plazo ya terminó pero siguen vigentes, y los que terminan en 30 días o menos.
  const ending = pending.ending_rentals;
  const past = ending.items.filter((r) => r.end_date < today);
  const soon = ending.items.filter((r) => r.end_date >= today);
  const more = ending.count - ending.items.length;
  if (past.length) {
    items.push({
      key: "ended",
      text:
        past.length === 1 ? (
          <>
            El plazo del contrato de {rentalLink(past[0].rental_id, past[0].property)} terminó el{" "}
            {formatDayMonth(past[0].end_date)} y sigue vigente.
          </>
        ) : (
          <>
            {capitalize(countWords(past.length, "contrato", "contratos"))} siguen vigentes aunque su plazo terminó:{" "}
            {joinNodes(
              past.map((r) => (
                <span key={r.rental_id}>
                  {rentalLink(r.rental_id, r.property)} ({formatShortDate(r.end_date)})
                </span>
              )),
            )}
            .
          </>
        ),
      detail:
        past.length === 1
          ? "Finalízalo en Arriendos o crea uno nuevo para renovarlo."
          : "Finalízalos en Arriendos o crea contratos nuevos para renovarlos.",
    });
  }
  if (soon.length) {
    items.push({
      key: "ending",
      text:
        soon.length === 1 ? (
          <>
            El contrato de {rentalLink(soon[0].rental_id, soon[0].property)} termina el {formatDayMonth(soon[0].end_date)}.
          </>
        ) : (
          <>
            {capitalize(countWords(soon.length, "contrato", "contratos"))} terminan en las próximas cuatro semanas:{" "}
            {joinNodes(
              soon.map((r) => (
                <span key={r.rental_id}>
                  {rentalLink(r.rental_id, r.property)} ({formatShortDate(r.end_date)})
                </span>
              )),
            )}
            .
          </>
        ),
      detail:
        (soon.length === 1
          ? "Falta decidir si se renueva o se publica la propiedad."
          : "Falta decidir si se renuevan o se publican las propiedades.") + (more > 0 ? ` Hay ${more} más en Arriendos.` : ""),
    });
  }

  // La propiedad que lleva más tiempo disponible.
  const available = pending.available_properties;
  const first = available.items[0];
  if (first) {
    items.push({
      key: "available",
      text: (
        <>
          <Link to={`/dashboard/propiedades?propiedad=${first.property.id}`} className={linkClasses}>
            {formatAddress(first.property)}
          </Link>{" "}
          {first.days === 0 ? "quedó disponible hoy" : `lleva ${first.days} ${plural(first.days, "día", "días")} disponible`}.
        </>
      ),
      detail: (
        <>
          {available.count > 1
            ? `${capitalize(countWords(available.count, "propiedad disponible", "propiedades disponibles", { feminine: true }))} en total · `
            : null}
          <Link to="/dashboard/riesgo" className={linkClasses}>
            Evaluar a un postulante
          </Link>
        </>
      ),
    });
  }

  // Cuotas vencidas sin pagar, también de meses anteriores.
  const overdue = pending.overdue;
  if (overdue.count) {
    items.push({
      key: "overdue",
      text: (
        <>
          {capitalize(countWords(overdue.count, "cuota atrasada suma", "cuotas atrasadas suman", { feminine: true }))}{" "}
          <Money amount={overdue.amount} />.
        </>
      ),
      detail: (
        <>
          {overdue.previous_months_count
            ? `${capitalize(numberWord(overdue.previous_months_count, { feminine: true }))} ${plural(overdue.previous_months_count, "es", "son")} de meses anteriores. `
            : null}
          <Link to="/dashboard/pagos" className={linkClasses}>
            Registrar pagos
          </Link>{" "}
          cuando lleguen las transferencias.
        </>
      ),
    });
  }

  // El próximo contrato que comienza.
  const upcoming = pending.upcoming_rentals;
  const next = upcoming.items[0];
  if (next) {
    items.push({
      key: "upcoming",
      text: (
        <>
          El contrato de {rentalLink(next.rental_id, next.property)} parte el {formatDayMonth(next.start_date)}.
        </>
      ),
      detail: (
        <>
          {next.first_amount != null ? (
            <>
              La primera cuota, de <Money amount={next.first_amount} />, vence ese día.
            </>
          ) : null}
          {upcoming.count > 1 ? ` Hay ${upcoming.count - 1} más por comenzar.` : null}
        </>
      ),
    });
  }

  return items;
}

export function PendingSection({
  pending,
  today,
  onOpenRental,
}: {
  pending: DashboardPending;
  today: string;
  onOpenRental: (id: PublicId) => void;
}) {
  const items = buildPendingItems(pending, today, onOpenRental);
  return (
    <section aria-labelledby="t-pendientes">
      <SectionHeader id="t-pendientes" title="Pendientes" aside={<span className="cifra text-tinta-3">{items.length}</span>} />
      {items.length ? (
        <ol className="mt-1 text-sm">
          {items.map((item, i) => (
            <li key={item.key} className="grid grid-cols-[1.25rem_1fr] gap-x-2 border-b border-linea-2 py-3.5 last:border-b-0">
              <span className="cifra pt-px text-tinta-3">{i + 1}</span>
              <div>
                <p>{item.text}</p>
                {item.detail ? <p className="mt-0.5 text-xs text-tinta-3">{item.detail}</p> : null}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 text-sm text-tinta-3">Nada pendiente por ahora.</p>
      )}
    </section>
  );
}
