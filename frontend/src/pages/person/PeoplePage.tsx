import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  GuardedActions,
  Cifra,
  FilterTabs,
  Highlight,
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
  cn,
} from "../../components/ui";
import { PersonFormPanel } from "../../components/person/PersonFormPanel";
import { PersonSheet } from "../../components/person/PersonSheet";
import { useCanWrite, useToday } from "../../hooks/useMe";
import { PEOPLE_PAGE_SIZE, usePeople, usePeopleSummary, type PersonKind } from "../../hooks/usePeople";
import { useDebounce } from "../../hooks/useDebounce";
import { useUrlPanel, useUrlState } from "../../hooks/useUrlState";
import { RentAmount } from "../../components/rental/RentAmount";
import { dueLabel, formatShortDate } from "../../utils/dates";
import { formatAddress } from "../../utils/formatters";
import { capitalize, countWords, numberWord, plural } from "../../utils/text";
import type { LandlordSummary, PeopleSummary, Person, PublicId, TenantSummary } from "../../types/api";
import { parsePublicId } from "../../utils/publicId";

const NEW_KIND: Record<string, PersonKind> = { propietario: "propietarios", arrendatario: "arrendatarios" };

/**
 * Personas con el diseño "Libro" (anexos/mockup/libro/personas.html): un directorio con filtro
 * Propietarios / Arrendatarios (?tipo=), búsqueda, ficha (?persona=ID) y formulario en el panel
 * (?nuevo=propietario|arrendatario, ?editar=ID). B5 da los resúmenes de cada fila.
 */
export default function PeoplePage(): React.ReactElement {
  const today = useToday();
  const { canWrite, reason } = useCanWrite();
  const [, setSearchParams] = useSearchParams();
  const [kindParam] = useUrlState("tipo", "propietarios");
  const kind: PersonKind = kindParam === "arrendatarios" ? "arrendatarios" : "propietarios";
  const [search] = useUrlState("q", "");
  const [pageParam, setPage] = useUrlState("pagina", "1");
  const page = Math.max(1, Number(pageParam) || 1);
  const [personParam, openPerson, closePerson] = useUrlPanel("persona");
  const [newParam, openNew, closeNew] = useUrlPanel("nuevo");
  const [editParam, openEdit, closeEdit] = useUrlPanel("editar");
  const personId = parsePublicId(personParam);
  const editId = parsePublicId(editParam);
  const newKind = NEW_KIND[newParam];

  const updateParams = (change: (next: URLSearchParams) => void) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        change(next);
        return next;
      },
      { replace: true },
    );

  const [query, setQuery] = useState(search);
  const debounced = useDebounce(query.trim(), 300);
  useEffect(() => {
    if (debounced !== search)
      updateParams((next) => {
        if (debounced) next.set("q", debounced);
        else next.delete("q");
        next.delete("pagina");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, search]);

  const changeKind = (value: PersonKind) =>
    updateParams((next) => {
      next.set("tipo", value);
      next.delete("pagina");
    });

  // Al guardar, el formulario se cambia por la ficha en la misma entrada del historial.
  const showSaved = (savedKind: PersonKind) => (id: PublicId) =>
    updateParams((next) => {
      next.delete("nuevo");
      next.delete("editar");
      next.set("tipo", savedKind);
      next.set("persona", String(id));
    });

  const summary = usePeopleSummary();
  const list = usePeople({ kind, search, page });
  const rows = list.data?.results ?? [];
  const count = list.data?.count ?? 0;

  return (
    <>
      <PageIntro
        eyebrow="Propietarios y arrendatarios"
        title="Personas"
        titleId="t-personas"
        actions={
          <GuardedActions reason={reason}>
            <Button variant="outline" color="neutral" onClick={() => openNew("propietario")} disabled={!canWrite}>
              Nuevo propietario
            </Button>
            <Button onClick={() => openNew("arrendatario")} disabled={!canWrite}>
              Nuevo arrendatario
            </Button>
          </GuardedActions>
        }
      >
        {summary.data ? <PeopleSentence summary={summary.data} /> : null}
      </PageIntro>

      <section className="mt-14" aria-labelledby="t-directorio">
        <SectionHeader
          id="t-directorio"
          title="Directorio"
          aside={
            <FilterTabs<PersonKind>
              aria-label="Tipo de persona"
              value={kind}
              onChange={changeKind}
              options={[
                { value: "propietarios", label: "Propietarios", count: summary.data?.landlords },
                { value: "arrendatarios", label: "Arrendatarios", count: summary.data?.tenants },
              ]}
            />
          }
        />
        <div className="mt-4 w-full sm:w-96">
          <TextField
            type="search"
            aria-label="Buscar personas"
            placeholder="Buscar por nombre, RUT o correo completo"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="mt-3">
          {list.isError ? (
            <Alert severity="error" className="my-6">
              No se pudo cargar el directorio. Intenta de nuevo en unos segundos.
            </Alert>
          ) : list.isLoading ? (
            <LoadingBlock />
          ) : (
            <Table className={cn(list.isPlaceholderData && "opacity-60")}>
              <caption className="sr-only">Personas del directorio. Selecciona una fila para ver la ficha.</caption>
              <THead>
                {kind === "propietarios" ? (
                  <tr className="text-left">
                    <TH>Nombre</TH>
                    <TH className="hidden sm:table-cell">RUT</TH>
                    <TH className="hidden md:table-cell">Propiedades</TH>
                    <TH className="hidden lg:table-cell">Cuenta para liquidaciones</TH>
                    <TH align="right">Arriendos al mes</TH>
                  </tr>
                ) : (
                  <tr className="text-left">
                    <TH>Nombre</TH>
                    <TH className="hidden sm:table-cell">RUT</TH>
                    <TH className="hidden md:table-cell">Arriendo</TH>
                    <TH>Próxima cuota</TH>
                    <TH align="right" className="hidden sm:table-cell">
                      Mensual
                    </TH>
                  </tr>
                )}
              </THead>
              <TBody>
                {rows.length ? (
                  rows.map((person) =>
                    kind === "propietarios" ? (
                      <LandlordRow key={person.id} person={person} onOpen={() => openPerson(person.id)} />
                    ) : (
                      <TenantRow key={person.id} person={person} today={today} onOpen={() => openPerson(person.id)} />
                    ),
                  )
                ) : (
                  <TableEmptyRow colSpan={5}>
                    {search
                      ? "No hay personas que coincidan con la búsqueda."
                      : kind === "propietarios"
                        ? "Todavía no hay propietarios."
                        : "Todavía no hay arrendatarios."}
                  </TableEmptyRow>
                )}
              </TBody>
            </Table>
          )}
        </div>
        {count > PEOPLE_PAGE_SIZE ? (
          <Pagination page={page - 1} count={count} rowsPerPage={PEOPLE_PAGE_SIZE} onPageChange={(p) => setPage(String(p + 1))} />
        ) : null}
      </section>

      <PersonSheet kind={kind} personId={personId} onClose={closePerson} onEdit={(id) => openEdit(id)} today={today} />
      <PersonFormPanel open={Boolean(newKind)} kind={newKind ?? kind} onClose={closeNew} onSaved={showSaved(newKind ?? kind)} />
      <PersonFormPanel open={editId != null} kind={kind} personId={editId} onClose={closeEdit} onSaved={showSaved(kind)} />
    </>
  );
}

/** "Tienes 14 propietarios y 23 arrendatarios, 21 de ellos con contrato vigente. Dos arrendatarios deben cuotas atrasadas." */
function PeopleSentence({ summary }: { summary: PeopleSummary }) {
  const { landlords, tenants, tenants_with_rental: withRental, tenants_overdue: overdue } = summary;
  if (!landlords && !tenants) return <>Todavía no hay personas en el directorio.</>;
  return (
    <>
      Tienes <Highlight>{countWords(landlords, "propietario", "propietarios")}</Highlight> y{" "}
      <Highlight>{countWords(tenants, "arrendatario", "arrendatarios")}</Highlight>
      {tenants
        ? `, ${withRental === tenants ? (tenants === 1 ? "con contrato vigente" : "todos con contrato vigente") : `${withRental} de ellos con contrato vigente`}`
        : ""}
      .
      {overdue ? (
        <>
          {" "}
          <Highlight tone="signal">
            {capitalize(numberWord(overdue))} {plural(overdue, "arrendatario debe", "arrendatarios deben")} cuotas atrasadas
          </Highlight>
          .
        </>
      ) : null}
    </>
  );
}

const nameCell = (person: Person) => (
  <>
    <button
      type="button"
      className="text-left decoration-linea underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
    >
      {person.surname}, {person.name}
    </button>
    <div className="mt-0.5 text-xs text-tinta-3">{person.email}</div>
  </>
);

function LandlordRow({ person, onOpen }: { person: Person; onOpen: () => void }) {
  const summary = (person.summary as LandlordSummary | null) ?? { properties: 0, rented: 0, monthly_rent: 0 };
  return (
    <TR onClick={onOpen}>
      <TD>{nameCell(person)}</TD>
      <TD className="cifra hidden whitespace-nowrap text-tinta-2 sm:table-cell">{person.rut}</TD>
      <TD className="hidden text-tinta-2 md:table-cell">
        {summary.properties ? plural(summary.properties, "1 propiedad", `${summary.properties} propiedades`) : "Sin propiedades"}
        {summary.properties ? (
          <div className="mt-0.5 text-xs text-tinta-3">
            {summary.rented === summary.properties
              ? summary.properties === 1
                ? "arrendada"
                : "todas arrendadas"
              : `${summary.rented} ${plural(summary.rented, "arrendada", "arrendadas")}`}
          </div>
        ) : null}
      </TD>
      <TD className="hidden text-tinta-2 lg:table-cell">
        {person.bank_name}
        <div className="mt-0.5 text-xs text-tinta-3">
          {person.bank_account_type_display} · <Cifra>{person.account_num}</Cifra>
        </div>
      </TD>
      <TD align="right" className="whitespace-nowrap">
        <Money amount={summary.monthly_rent} />
      </TD>
    </TR>
  );
}

function TenantRow({ person, today, onOpen }: { person: Person; today: string; onOpen: () => void }) {
  const rental = (person.summary as TenantSummary | null)?.active_rental ?? null;
  const next = rental?.next_installment ?? null;
  const late = next != null && next.due_date < today;
  return (
    <TR onClick={onOpen}>
      <TD>{nameCell(person)}</TD>
      <TD className="cifra hidden whitespace-nowrap text-tinta-2 sm:table-cell">{person.rut}</TD>
      <TD className="hidden text-tinta-2 md:table-cell">
        {rental ? (
          <>
            {formatAddress(rental.property)}
            <div className="mt-0.5 text-xs text-tinta-3">{rental.property.town}</div>
          </>
        ) : (
          <span className="text-tinta-3">Sin arriendo vigente</span>
        )}
      </TD>
      <TD className="whitespace-nowrap">
        {next ? (
          <>
            <span className={cn("cifra", late && "text-ladrillo")}>{formatShortDate(next.due_date)}</span>
            <div className={cn("mt-0.5 text-xs", late ? "text-ladrillo" : "text-tinta-3")}>{dueLabel(next.due_date, today)}</div>
          </>
        ) : (
          <span className="text-tinta-3">—</span>
        )}
      </TD>
      <TD align="right" className="hidden whitespace-nowrap sm:table-cell">
        {rental ? <RentAmount amount={rental.price_clp} uf={rental.price_uf} /> : <span className="text-tinta-3">—</span>}
      </TD>
    </TR>
  );
}
