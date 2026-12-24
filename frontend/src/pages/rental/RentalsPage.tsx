import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  GuardedActions,
  Cifra,
  FilterTabs,
  Highlight,
  InstallmentGrid,
  LoadingBlock,
  Money,
  PageIntro,
  Pagination,
  SectionHeader,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
  TableEmptyRow,
  TextField,
  TotalLine,
  cn,
} from "../../components/ui";
import { NewRentalPanel } from "../../components/rental/NewRentalPanel";
import { RentalSheet, rentalAddress } from "../../components/rental/RentalSheet";
import { useCanWrite, useToday } from "../../hooks/useMe";
import { RENTALS_PAGE_SIZE, useRentalSummary, useRentals, type RentalFilter } from "../../hooks/useRental";
import { useDebounce } from "../../hooks/useDebounce";
import { useUrlPanel, useUrlState } from "../../hooks/useUrlState";
import { RentAmount } from "../../components/rental/RentAmount";
import { dueLabel, formatDayMonth, formatMediumDate, monthNameFromISO } from "../../utils/dates";
import { formatMoney } from "../../utils/formatters";
import { paymentStatus } from "../../utils/installments";
import { capitalize, countWords, numberWord, plural } from "../../utils/text";
import type { PublicId, Rental, RentalSummary } from "../../types/api";
import { parsePublicId } from "../../utils/publicId";

const FILTERS: RentalFilter[] = ["vigentes", "terminar", "finalizados", "todos"];
const FILTER_LABEL: Record<RentalFilter, string> = {
  vigentes: "Vigentes",
  terminar: "Por terminar",
  finalizados: "Finalizados",
  todos: "Todos",
};
const SUMMARY_KEY: Record<RentalFilter, keyof RentalSummary> = {
  vigentes: "active",
  terminar: "ending",
  finalizados: "ended",
  todos: "all",
};
const TOTAL_LABEL: Record<RentalFilter, string> = {
  vigentes: "Suma mensual de los contratos vigentes",
  terminar: "Suma mensual de los que terminan pronto",
  finalizados: "Suma mensual que tenían",
  todos: "Suma mensual",
};
const EMPTY: Record<RentalFilter, string> = {
  vigentes: "No hay contratos vigentes.",
  terminar: "Ningún contrato termina en las próximas cuatro semanas.",
  finalizados: "No hay contratos finalizados.",
  todos: "Todavía no hay contratos. Crea el primero con «Nuevo arriendo».",
};

/**
 * Arriendos con el diseño "Libro" (anexos/mockup/libro/arriendos.html): frase de la cartera, filtros
 * por estado (B3), búsqueda, grilla de cuotas por contrato, ficha con acciones y nuevo contrato en
 * el panel. Los filtros, la búsqueda, la página y los paneles quedan en la URL.
 */
export default function RentalsPage(): React.ReactElement {
  const today = useToday();
  const { canWrite, reason } = useCanWrite();
  const [, setSearchParams] = useSearchParams();
  const [filterParam] = useUrlState("filtro", "vigentes");
  const filter: RentalFilter = FILTERS.includes(filterParam as RentalFilter) ? (filterParam as RentalFilter) : "vigentes";
  const [search] = useUrlState("q", "");
  const [pageParam, setPage] = useUrlState("pagina", "1");
  const page = Math.max(1, Number(pageParam) || 1);
  const [rentalParam, openRental, closeRental] = useUrlPanel("arriendo");
  const [newParam, openNew, closeNew] = useUrlPanel("nuevo");
  // ?nuevo=1&propiedad=ID abre el formulario con la propiedad elegida (desde su ficha).
  const [newPropertyParam] = useUrlState("propiedad", "");
  const rentalId = parsePublicId(rentalParam);

  // La búsqueda se escribe libre y llega a la URL (y a la API) 300 ms después.
  const [query, setQuery] = useState(search);
  const debounced = useDebounce(query.trim(), 300);
  useEffect(() => {
    if (debounced !== search) {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (debounced) next.set("q", debounced);
          else next.delete("q");
          next.delete("pagina");
          return next;
        },
        { replace: true },
      );
    }
  }, [debounced, search, setSearchParams]);

  const overall = useRentalSummary();
  const summary = useRentalSummary(search);
  const list = useRentals({ filter, search, page });

  const changeFilter = (value: RentalFilter) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === "vigentes") next.delete("filtro");
        else next.set("filtro", value);
        next.delete("pagina");
        return next;
      },
      { replace: true },
    );

  // Al crear un contrato se cambia el formulario por la ficha del nuevo, en la misma entrada del historial.
  const showCreated = (id: PublicId) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("nuevo");
        next.delete("propiedad");
        next.set("arriendo", String(id));
        return next;
      },
      { replace: true },
    );

  const rows = list.data?.results ?? [];
  const count = list.data?.count ?? 0;

  return (
    <>
      <PageIntro
        eyebrow="Contratos de arriendo"
        title="Arriendos"
        titleId="t-arriendos"
        actions={
          <GuardedActions reason={reason}>
            <Button onClick={() => openNew("1")} disabled={!canWrite}>
              Nuevo arriendo
            </Button>
          </GuardedActions>
        }
      >
        {overall.data ? <PortfolioSentence summary={overall.data} /> : null}
      </PageIntro>

      <section className="mt-14" aria-labelledby="t-contratos">
        <SectionHeader
          id="t-contratos"
          title="Contratos"
          aside={
            <FilterTabs<RentalFilter>
              aria-label="Filtrar contratos"
              value={filter}
              onChange={changeFilter}
              options={FILTERS.map((value) => ({
                value,
                label: FILTER_LABEL[value],
                count: summary.data?.[SUMMARY_KEY[value]].count,
              }))}
            />
          }
        />
        <div className="mt-4 w-full sm:w-96">
          <TextField
            type="search"
            aria-label="Buscar contratos"
            placeholder="Buscar por dirección, comuna o arrendatario"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="mt-3">
          {list.isError ? (
            <Alert severity="error" className="my-6">
              No se pudieron cargar los contratos. Intenta de nuevo en unos segundos.
            </Alert>
          ) : list.isLoading ? (
            <LoadingBlock />
          ) : (
            <Table className={cn(list.isPlaceholderData && "opacity-60")}>
              <caption className="sr-only">Contratos de arriendo. Selecciona una fila para ver la ficha.</caption>
              <THead>
                <tr className="text-left">
                  <TH>Propiedad</TH>
                  <TH className="hidden md:table-cell">Arrendatario</TH>
                  <TH className="hidden lg:table-cell">Cuotas</TH>
                  <TH>Estado</TH>
                  <TH align="right">Mensual</TH>
                </tr>
              </THead>
              <TBody>
                {rows.length ? (
                  rows.map((rental) => (
                    <RentalRow key={rental.id} rental={rental} today={today} onOpen={() => openRental(rental.id)} />
                  ))
                ) : (
                  <TableEmptyRow colSpan={5}>
                    {search ? "No hay contratos que coincidan con la búsqueda." : EMPTY[filter]}
                  </TableEmptyRow>
                )}
              </TBody>
            </Table>
          )}
        </div>
        {count > RENTALS_PAGE_SIZE ? (
          <Pagination
            page={page - 1}
            count={count}
            rowsPerPage={RENTALS_PAGE_SIZE}
            onPageChange={(p) => setPage(String(p + 1))}
          />
        ) : null}
        <TotalLine label={TOTAL_LABEL[filter]} value={<Money amount={summary.data?.[SUMMARY_KEY[filter]].monthly ?? 0} />} />
      </section>

      <RentalSheet rentalId={rentalId} onClose={closeRental} today={today} />
      <NewRentalPanel
        open={newParam !== ""}
        onClose={closeNew}
        onCreated={showCreated}
        today={today}
        initialPropertyId={parsePublicId(newPropertyParam)}
      />
    </>
  );
}

/** "Tienes 21 contratos vigentes que suman $8.420.000 al mes. Dos están por terminar y uno parte el 1 de diciembre." */
function PortfolioSentence({ summary }: { summary: RentalSummary }) {
  const { active, ending, upcoming } = summary;
  if (active.count === 0) {
    return (
      <>
        No tienes contratos vigentes
        {summary.ended.count ? `; hay ${countWords(summary.ended.count, "finalizado", "finalizados")}` : ""}. Crea uno con «Nuevo
        arriendo».
      </>
    );
  }
  const parts: string[] = [];
  if (ending.count)
    parts.push(
      `${capitalize(numberWord(ending.count, { pronoun: true }))} ${plural(ending.count, "está", "están")} por terminar`,
    );
  if (upcoming.count && upcoming.next_start) {
    const startText =
      upcoming.count === 1
        ? `uno parte el ${formatDayMonth(upcoming.next_start)}`
        : `${numberWord(upcoming.count)} están por comenzar, el primero el ${formatDayMonth(upcoming.next_start)}`;
    parts.push(parts.length ? startText : capitalize(startText));
  }
  return (
    <>
      Tienes <Highlight>{countWords(active.count, "contrato vigente", "contratos vigentes")}</Highlight> que{" "}
      {plural(active.count, "suma", "suman")} <Highlight>{formatMoney(active.monthly)}</Highlight> al mes.
      {parts.length ? ` ${parts.join(" y ")}.` : ""}
    </>
  );
}

function RentalRow({ rental, today, onOpen }: { rental: Rental; today: string; onOpen: () => void }) {
  const muted = !rental.active;
  const tenant = rental.tenant_detail;
  const { paid, total } = rental.installments;
  return (
    // El botón de la dirección da acceso con teclado; su clic sube hasta la fila.
    <TR onClick={onOpen}>
      <TD>
        <button
          type="button"
          className={cn(
            "text-left decoration-linea underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none",
            muted && "text-tinta-3",
          )}
        >
          {rentalAddress(rental)}
        </button>
        <div className="mt-0.5 text-xs text-tinta-3">
          {rental.property_detail?.town_name}
          <span className="md:hidden"> · {tenant?.full_name}</span>
        </div>
      </TD>
      <TD className={cn("hidden md:table-cell", muted ? "text-tinta-3" : "text-tinta-2")}>
        {tenant?.full_name}
        <div className="cifra mt-0.5 text-xs text-tinta-3">{tenant?.rut}</div>
      </TD>
      <TD className="hidden lg:table-cell">
        <div aria-hidden="true">
          <InstallmentGrid
            size="xs"
            columns={12}
            items={rental.schedule.map((p, i) => ({
              key: p.id,
              status: paymentStatus(p, today),
              description: `Cuota ${i + 1}`,
            }))}
          />
        </div>
        <div className="mt-1 text-xs text-tinta-3">
          <Cifra>{paid}</Cifra> de <Cifra>{total}</Cifra> {plural(total, "pagada", "pagadas")}
        </div>
      </TD>
      <TD className="whitespace-nowrap">
        <StatusCell rental={rental} today={today} />
      </TD>
      <TD align="right" className={cn("whitespace-nowrap", muted && "text-tinta-3")}>
        <RentAmount amount={rental.price_clp} uf={rental.price_uf} />
      </TD>
    </TR>
  );
}

function StatusCell({ rental, today }: { rental: Rental; today: string }) {
  const detail = (text: string) => <div className="mt-0.5 text-xs text-tinta-3">{text}</div>;
  let main: React.ReactNode;
  if (rental.status === "ended") {
    main = (
      <>
        <span className="text-tinta-3">Finalizado</span>
        {rental.ended_on ? detail(`el ${formatMediumDate(rental.ended_on)}`) : null}
      </>
    );
  } else if (rental.status === "upcoming") {
    main = (
      <>
        <span>Parte el {formatMediumDate(rental.start_date)}</span>
        {detail(`firmado el ${formatMediumDate(rental.created_at.slice(0, 10))}`)}
      </>
    );
  } else if (rental.status === "ending" && rental.end_date < today) {
    main = (
      <>
        <span>Plazo terminado</span>
        {detail(`el ${formatMediumDate(rental.end_date)}`)}
      </>
    );
  } else if (rental.status === "ending") {
    main = (
      <>
        {/* "Termina en 12 días", "Termina mañana", "Termina hoy". */}
        <span>Termina {dueLabel(rental.end_date, today)}</span>
        {detail(`el ${formatMediumDate(rental.end_date)}`)}
      </>
    );
  } else {
    main = (
      <>
        <span className="text-tinta-2">Vigente</span>
        {detail(`hasta ${formatMediumDate(rental.end_date)}`)}
      </>
    );
  }
  const overdue = rental.schedule.filter((p) => paymentStatus(p, today) === "overdue");
  return (
    <>
      {main}
      {overdue.length ? (
        <div className="mt-0.5 text-xs text-ladrillo">
          {overdue.length === 1
            ? `cuota de ${monthNameFromISO(overdue[0].due_date)} atrasada`
            : `${countWords(overdue.length, "cuota atrasada", "cuotas atrasadas", { feminine: true })}`}
        </div>
      ) : null}
    </>
  );
}
