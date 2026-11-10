import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  FilterTabs,
  Highlight,
  LoadingBlock,
  PageIntro,
  Pagination,
  SectionHeader,
  Select,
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
import { PropertyFormPanel } from "../../components/property/PropertyFormPanel";
import { PropertySheet } from "../../components/property/PropertySheet";
import { usePropertyTypes } from "../../hooks/useCoreData";
import { useUf } from "../../hooks/useDashboard";
import { useToday } from "../../hooks/useMe";
import { PROPERTIES_PAGE_SIZE, useProperties, usePropertySummary, type PropertyFilter } from "../../hooks/useProperties";
import { useDebounce } from "../../hooks/useDebounce";
import { useUrlPanel, useUrlState } from "../../hooks/useUrlState";
import { daysAgoLabel, formatMediumDate } from "../../utils/dates";
import { formatPropertyValue, formatUfValue, propertyAddress, propertyBrief } from "../../utils/property";
import { countWords } from "../../utils/text";
import type { Property, PropertySummary } from "../../types/api";

const FILTERS: PropertyFilter[] = ["todas", "arrendadas", "disponibles"];
const FILTER_LABEL: Record<PropertyFilter, string> = { todas: "Todas", arrendadas: "Arrendadas", disponibles: "Disponibles" };
const SUMMARY_KEY: Record<PropertyFilter, "all" | "rented" | "available"> = {
  todas: "all",
  arrendadas: "rented",
  disponibles: "available",
};

/**
 * Propiedades con el diseño "Libro" (anexos/mockup/libro/propiedades.html): frase de la cartera,
 * filtros por estado, búsqueda y tipo, valor total en UF, ficha (?propiedad=ID) y alta o edición en
 * el panel (?nueva=1, ?editar=ID). B4 da la disponibilidad y los contratos de cada propiedad.
 */
export default function PropertiesPage(): React.ReactElement {
  const today = useToday();
  const uf = useUf();
  const types = usePropertyTypes();
  const [, setSearchParams] = useSearchParams();
  const [filterParam] = useUrlState("filtro", "todas");
  const filter: PropertyFilter = FILTERS.includes(filterParam as PropertyFilter) ? (filterParam as PropertyFilter) : "todas";
  const [search] = useUrlState("q", "");
  const [type] = useUrlState("tipo", "");
  const [pageParam, setPage] = useUrlState("pagina", "1");
  const page = Math.max(1, Number(pageParam) || 1);
  const [propertyParam, openProperty, closeProperty] = useUrlPanel("propiedad");
  const [newParam, openNew, closeNew] = useUrlPanel("nueva");
  const [editParam, openEdit, closeEdit] = useUrlPanel("editar");
  const propertyId = /^\d+$/.test(propertyParam) ? Number(propertyParam) : null;
  const editId = /^\d+$/.test(editParam) ? Number(editParam) : null;

  // Cambia parámetros de la lista y vuelve a la primera página, sin agregar pasos al historial.
  const setListParam = (key: string, value: string, fallback = "") =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value && value !== fallback) next.set(key, value);
        else next.delete(key);
        next.delete("pagina");
        return next;
      },
      { replace: true },
    );

  const [query, setQuery] = useState(search);
  const debounced = useDebounce(query.trim(), 300);
  useEffect(() => {
    if (debounced !== search) setListParam("q", debounced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, search]);

  // Al guardar, el formulario se cambia por la ficha de la propiedad en la misma entrada del historial.
  const showSaved = (id: number) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("nueva");
        next.delete("editar");
        next.set("propiedad", String(id));
        return next;
      },
      { replace: true },
    );

  const overall = usePropertySummary();
  const summary = usePropertySummary({ search, type });
  const list = useProperties({ filter, search, type, page });
  const rows = list.data?.results ?? [];
  const count = list.data?.count ?? 0;
  const ufValue = uf.data?.value;

  return (
    <>
      <PageIntro
        eyebrow="Cartera administrada"
        title="Propiedades"
        titleId="t-propiedades"
        actions={<Button onClick={() => openNew("1")}>Nueva propiedad</Button>}
      >
        {overall.data ? <PortfolioSentence summary={overall.data} /> : null}
      </PageIntro>

      <section className="mt-14" aria-labelledby="t-cartera">
        <SectionHeader
          id="t-cartera"
          title="Cartera"
          aside={
            <FilterTabs<PropertyFilter>
              aria-label="Filtrar por estado"
              value={filter}
              onChange={(value) => setListParam("filtro", value, "todas")}
              options={FILTERS.map((value) => ({
                value,
                label: FILTER_LABEL[value],
                count: summary.data?.[SUMMARY_KEY[value]].count,
              }))}
            />
          }
        />
        <div className="mt-4 flex flex-wrap gap-3">
          <div className="w-full sm:w-96">
            <TextField
              type="search"
              aria-label="Buscar propiedades"
              placeholder="Buscar por dirección, comuna, propietario o rol"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="w-full sm:w-52">
            <Select aria-label="Tipo de propiedad" value={type} onChange={(e) => setListParam("tipo", e.target.value)}>
              <option value="">Todos los tipos</option>
              {((types.data ?? []) as { id: number; name: string }[]).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="mt-3">
          {list.isError ? (
            <Alert severity="error" className="my-6">
              No se pudieron cargar las propiedades. Intenta de nuevo en unos segundos.
            </Alert>
          ) : list.isLoading ? (
            <LoadingBlock />
          ) : (
            <Table className={cn(list.isPlaceholderData && "opacity-60")}>
              <caption className="sr-only">Propiedades de la cartera. Selecciona una fila para ver la ficha.</caption>
              <THead>
                <tr className="text-left">
                  <TH>Dirección</TH>
                  <TH className="hidden md:table-cell">Tipo</TH>
                  <TH className="hidden lg:table-cell">Propietario</TH>
                  <TH>Estado</TH>
                  <TH align="right" className="hidden sm:table-cell">
                    Valor
                  </TH>
                </tr>
              </THead>
              <TBody>
                {rows.length ? (
                  rows.map((p) => (
                    <PropertyRow key={p.id} property={p} today={today} uf={ufValue} onOpen={() => openProperty(p.id)} />
                  ))
                ) : (
                  <TableEmptyRow colSpan={5}>
                    {search || type
                      ? "No hay propiedades que coincidan con la búsqueda."
                      : "Todavía no hay propiedades. Crea la primera con «Nueva propiedad»."}
                  </TableEmptyRow>
                )}
              </TBody>
            </Table>
          )}
        </div>
        {count > PROPERTIES_PAGE_SIZE ? (
          <Pagination
            page={page - 1}
            count={count}
            rowsPerPage={PROPERTIES_PAGE_SIZE}
            onPageChange={(p) => setPage(String(p + 1))}
          />
        ) : null}
        <TotalLine
          label="Valor total"
          value={<span className="cifra">{formatUfValue(summary.data?.[SUMMARY_KEY[filter]].value_uf ?? 0)}</span>}
        />
      </section>

      <PropertySheet propertyId={propertyId} onClose={closeProperty} onEdit={(id) => openEdit(id)} today={today} />
      <PropertyFormPanel open={newParam !== ""} onClose={closeNew} onSaved={showSaved} />
      <PropertyFormPanel open={editId != null} propertyId={editId} onClose={closeEdit} onSaved={showSaved} />
    </>
  );
}

/** "Administras 24 propiedades de 14 propietarios. 21 están arrendadas y 3 disponibles; Av. Matta 820 lleva 23 días sin arrendatario." */
function PortfolioSentence({ summary }: { summary: PropertySummary }) {
  const { all, rented, available, landlords, oldest_available: oldest } = summary;
  if (!all.count) return <>Todavía no administras propiedades. Crea la primera con «Nueva propiedad».</>;
  // Sin cifras sueltas en los extremos ("0 están arrendadas"): el caso mixto lleva las del mockup.
  const occupancy =
    rented.count === 0
      ? "Ninguna está arrendada"
      : available.count === 0
        ? `${all.count === 1 ? "Está arrendada" : "Todas están arrendadas"}`
        : `${rented.count} ${rented.count === 1 ? "está arrendada" : "están arrendadas"} y ${available.count} ${
            available.count === 1 ? "disponible" : "disponibles"
          }`;
  return (
    <>
      Administras <Highlight>{countWords(all.count, "propiedad", "propiedades", { feminine: true })}</Highlight> de{" "}
      {countWords(landlords, "propietario", "propietarios")}. {occupancy}
      {oldest ? (
        <>
          ; <Highlight>{oldest.address}</Highlight>{" "}
          {oldest.days === 0
            ? "quedó disponible hoy"
            : `lleva ${oldest.days} ${oldest.days === 1 ? "día" : "días"} sin arrendatario`}
        </>
      ) : null}
      .
    </>
  );
}

function PropertyRow({
  property: p,
  today,
  uf,
  onOpen,
}: {
  property: Property;
  today: string;
  uf?: number | null;
  onOpen: () => void;
}) {
  const rental = p.current_rental;
  let status: React.ReactNode;
  if (rental) {
    status = (
      <>
        <span className="text-tinta-2">Arrendada</span>
        <div className="mt-0.5 text-xs text-tinta-3">
          {rental.tenant.full_name} ·{" "}
          {rental.status === "upcoming"
            ? `desde el ${formatMediumDate(rental.start_date)}`
            : rental.end_date
              ? `hasta ${formatMediumDate(rental.end_date)}`
              : "vigente"}
        </div>
      </>
    );
  } else if (!p.active) {
    status = <span className="text-tinta-3">Inactiva</span>;
  } else {
    status = (
      <>
        <span>Disponible</span>
        {p.available_since ? <div className="mt-0.5 text-xs text-tinta-3">{daysAgoLabel(p.available_since, today)}</div> : null}
      </>
    );
  }
  return (
    // El botón de la dirección da acceso con teclado; su clic sube hasta la fila.
    <TR onClick={onOpen}>
      <TD>
        <button
          type="button"
          className="text-left decoration-linea underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
        >
          {propertyAddress(p)}
        </button>
        <div className="mt-0.5 text-xs text-tinta-3">
          {p.town_name}
          <span className="md:hidden"> · {p.property_type_name}</span>
        </div>
      </TD>
      <TD className="hidden whitespace-nowrap text-tinta-2 md:table-cell">
        {propertyBrief(p)}
        {p.rol_sii ? (
          <div className="mt-0.5 text-xs text-tinta-3">
            rol <span className="cifra">{p.rol_sii}</span>
          </div>
        ) : null}
      </TD>
      <TD className="hidden text-tinta-2 lg:table-cell">{p.landlord_name}</TD>
      <TD>{status}</TD>
      <TD align="right" className="cifra hidden whitespace-nowrap sm:table-cell">
        {formatPropertyValue(p, uf)}
      </TD>
    </TR>
  );
}
