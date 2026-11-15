import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  GuardedActions,
  Checkbox,
  FilterTabs,
  Highlight,
  LoadingBlock,
  PageIntro,
  Pagination,
  SectionHeader,
  Select,
  SidePanel,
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
  linkClasses,
  useToast,
} from "../../components/ui";
import { PropertyFormPanel } from "../../components/property/PropertyFormPanel";
import { PropertySheet } from "../../components/property/PropertySheet";
import { usePropertyTypes } from "../../hooks/useCoreData";
import { useUf } from "../../hooks/useDashboard";
import { useMe, useToday, writeAccess } from "../../hooks/useMe";
import {
  PROPERTIES_PAGE_SIZE,
  useProperties,
  usePropertyActions,
  usePropertySummary,
  type PropertyFilter,
} from "../../hooks/useProperties";
import { useAgents } from "../../hooks/useUsers";
import { apiErrorMessage } from "../../utils/apiErrors";
import { roleLabel } from "../../utils/roles";
import { useDebounce } from "../../hooks/useDebounce";
import { useUrlPanel, useUrlState } from "../../hooks/useUrlState";
import { daysAgoLabel, formatMediumDate } from "../../utils/dates";
import { formatPropertyValue, formatUfValue, propertyAddress, propertyBrief } from "../../utils/property";
import { capitalize, countWords } from "../../utils/text";
import type { AgentRef, Property, PropertySummary, PublicId } from "../../types/api";
import { parsePublicId } from "../../utils/publicId";

const FILTERS: PropertyFilter[] = ["todas", "arrendadas", "disponibles", "sin-corredor", "archivadas"];
const FILTER_LABEL: Record<PropertyFilter, string> = {
  todas: "Todas",
  arrendadas: "Arrendadas",
  disponibles: "Disponibles",
  "sin-corredor": "Sin corredor",
  archivadas: "Archivadas",
};
const SUMMARY_KEY: Record<PropertyFilter, "all" | "rented" | "available" | "unassigned" | "archived"> = {
  todas: "all",
  arrendadas: "rented",
  disponibles: "available",
  "sin-corredor": "unassigned",
  archivadas: "archived",
};

/**
 * Propiedades con el diseño "Libro" (anexos/mockup/libro/propiedades.html): frase de la cartera,
 * filtros por estado, búsqueda y tipo, valor total en UF, ficha (?propiedad=ID) y alta o edición en
 * el panel (?nueva=1, ?editar=ID). B4 da la disponibilidad y los contratos de cada propiedad.
 *
 * En una persona jurídica, quienes ven toda la cartera tienen la columna y el filtro del corredor a
 * cargo (?corredor=ID); el titular, los administradores y los supervisores además ven las que no
 * tienen corredor (?filtro=sin-corredor) y las reasignan en lote (plan de la consola, 4.5).
 *
 * Las archivadas (?filtro=archivadas) no cuentan para el límite del plan; al llegar al límite,
 * "Nueva propiedad" explica qué hacer en vez de abrir el formulario (plan de la consola, 4.6).
 */
export default function PropertiesPage(): React.ReactElement {
  const today = useToday();
  const uf = useUf();
  const types = usePropertyTypes();
  const me = useMe().data;
  const legal = me?.organization?.kind === "legal";
  const { canWrite, reason: readOnlyReason } = writeAccess(me);
  const canAssign = Boolean(me?.permissions.assign_agents);
  const agentColumn = legal && Boolean(me?.permissions.see_all_properties);
  const agents = useAgents({ enabled: agentColumn });
  const filters = FILTERS.filter((f) => f !== "sin-corredor" || canAssign);
  const [, setSearchParams] = useSearchParams();
  const [filterParam] = useUrlState("filtro", "todas");
  const filter: PropertyFilter = filters.includes(filterParam as PropertyFilter) ? (filterParam as PropertyFilter) : "todas";
  const [search] = useUrlState("q", "");
  const [typeParam] = useUrlState("tipo", "");
  const type = parsePublicId(typeParam) ?? "";
  const [agentParam] = useUrlState("corredor", "");
  const agent = agentColumn ? (parsePublicId(agentParam) ?? "") : "";
  const [pageParam, setPage] = useUrlState("pagina", "1");
  const page = Math.max(1, Number(pageParam) || 1);
  const [propertyParam, openProperty, closeProperty] = useUrlPanel("propiedad");
  const [newParam, openNew, closeNew] = useUrlPanel("nueva");
  const [limitOpen, setLimitOpen] = useState(false);
  const organization = me?.organization;
  const propertyLimit = organization?.limits?.properties ?? null;
  const atLimit = propertyLimit != null && (organization?.usage?.properties ?? 0) >= propertyLimit;
  const [editParam, openEdit, closeEdit] = useUrlPanel("editar");
  const propertyId = parsePublicId(propertyParam);
  const editId = parsePublicId(editParam);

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
  const showSaved = (id: PublicId) =>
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
  const summary = usePropertySummary({ search, type, agent });
  const list = useProperties({ filter, search, type, agent, page });
  const rows = list.data?.results ?? [];
  const count = list.data?.count ?? 0;
  const ufValue = uf.data?.value;
  const agentName = agents.data?.find((a) => String(a.id) === agent)?.full_name;

  // Selección para reasignar en lote (no entre las archivadas); se vacía al cambiar la lista.
  const selecting = canAssign && canWrite && filter !== "archivadas";
  const [selected, setSelected] = useState<Set<PublicId>>(() => new Set());
  const listKey = JSON.stringify([filter, search, type, agent, page]);
  useEffect(() => setSelected(new Set()), [listKey]);
  const toggle = (id: PublicId, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <>
      <PageIntro
        eyebrow="Cartera administrada"
        title="Propiedades"
        titleId="t-propiedades"
        actions={
          <GuardedActions reason={readOnlyReason}>
            <Button onClick={() => (atLimit ? setLimitOpen(true) : openNew("1"))} disabled={!canWrite}>
              Nueva propiedad
            </Button>
          </GuardedActions>
        }
      >
        {overall.data ? (
          <PortfolioSentence
            summary={overall.data}
            unassigned={canAssign ? overall.data.unassigned.count : 0}
            onUnassigned={() => setListParam("filtro", "sin-corredor", "todas")}
            quota={
              organization?.kind === "natural" && propertyLimit != null
                ? { limit: propertyLimit, plan: organization.subscription?.plan.name ?? null }
                : undefined
            }
          />
        ) : null}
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
              options={filters.map((value) => ({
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
              {((types.data ?? []) as { id: PublicId; name: string }[]).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
          {agentColumn ? (
            <div className="w-full sm:w-60">
              <Select aria-label="Corredor a cargo" value={agent} onChange={(e) => setListParam("corredor", e.target.value)}>
                <option value="">Todos los corredores</option>
                {(agents.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.full_name}
                    {a.id === me?.id ? " (tú)" : ""}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
        </div>

        {selecting && selected.size ? (
          <BulkReassign ids={[...selected]} agents={agents.data ?? []} meId={me?.id} onDone={() => setSelected(new Set())} />
        ) : null}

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
                  {selecting ? (
                    <TH className="w-8 !pr-2">
                      <span className="sr-only">Seleccionar</span>
                    </TH>
                  ) : null}
                  <TH>Dirección</TH>
                  <TH className="hidden md:table-cell">Tipo</TH>
                  <TH className="hidden lg:table-cell">Propietario</TH>
                  {agentColumn ? <TH className="hidden xl:table-cell">Corredor a cargo</TH> : null}
                  <TH>Estado</TH>
                  <TH align="right" className="hidden sm:table-cell">
                    Valor
                  </TH>
                </tr>
              </THead>
              <TBody>
                {rows.length ? (
                  rows.map((p) => (
                    <PropertyRow
                      key={p.id}
                      property={p}
                      today={today}
                      uf={ufValue}
                      onOpen={() => openProperty(p.id)}
                      meId={me?.id}
                      agentColumn={agentColumn}
                      selection={
                        selecting
                          ? {
                              checked: selected.has(p.id),
                              onChange: (on) => toggle(p.id, on),
                            }
                          : undefined
                      }
                    />
                  ))
                ) : (
                  <TableEmptyRow colSpan={5 + (selecting ? 1 : 0) + (agentColumn ? 1 : 0)}>
                    {filter === "sin-corredor" && !search && !type && !agent
                      ? "Todas las propiedades tienen corredor a cargo."
                      : filter === "archivadas" && !search && !type && !agent
                        ? "No hay propiedades archivadas."
                      : search || type || agent || filter !== "todas"
                        ? `No hay propiedades que coincidan con la búsqueda${agentName ? ` a cargo de ${agentName}` : ""}.`
                        : canWrite
                          ? "Todavía no hay propiedades. Crea la primera con «Nueva propiedad»."
                          : "Todavía no hay propiedades."}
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

      <PropertySheet
        propertyId={propertyId}
        onClose={closeProperty}
        onEdit={canWrite ? (id) => openEdit(id) : undefined}
        today={today}
      />
      <PropertyFormPanel open={newParam !== ""} onClose={closeNew} onSaved={showSaved} />
      <LimitPanel
        open={limitOpen}
        onClose={() => setLimitOpen(false)}
        limit={propertyLimit}
        used={organization?.usage?.properties ?? 0}
        plan={organization?.subscription?.plan.name ?? null}
        canViewPlan={Boolean(me?.permissions.view_plan)}
        onShowAvailable={() => {
          setLimitOpen(false);
          setListParam("filtro", "disponibles", "todas");
        }}
      />
      <PropertyFormPanel open={editId != null} propertyId={editId} onClose={closeEdit} onSaved={showSaved} />
    </>
  );
}

/**
 * Reasignar en lote (POST api/properties/assign-agent/): la barra aparece al elegir propiedades en la
 * lista. Solo titular, administradores y supervisores.
 */
function BulkReassign({ ids, agents, meId, onDone }: { ids: PublicId[]; agents: AgentRef[]; meId?: PublicId; onDone: () => void }) {
  const { assignAgent } = usePropertyActions();
  const toast = useToast();
  const [target, setTarget] = useState("");
  const submit = async () => {
    if (!target) return;
    try {
      const result = await assignAgent.mutateAsync({
        properties: ids,
        agent: target,
      });
      const name = agents.find((a) => a.id === target)?.full_name ?? "esa persona";
      toast.show(
        `${capitalize(countWords(result.updated, "propiedad quedó", "propiedades quedaron", { feminine: true }))} a cargo de ${name}.`,
      );
      onDone();
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudieron reasignar las propiedades."), { tone: "signal" });
    }
  };
  return (
    <div
      role="region"
      aria-label="Reasignar en lote"
      className="mt-4 flex flex-wrap items-center gap-3 border-y border-linea py-3 text-sm"
    >
      <span className="text-tinta">
        {countWords(ids.length, "seleccionada", "seleccionadas", {
          feminine: true,
        })}
      </span>
      <div className="w-full sm:w-64">
        <Select aria-label="Reasignar a" placeholder="Reasignar a…" value={target} onChange={(e) => setTarget(e.target.value)}>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.full_name}
              {a.id === meId ? " (tú)" : ""} · {roleLabel(a.role)}
            </option>
          ))}
        </Select>
      </div>
      <Button size="sm" onClick={submit} disabled={!target} loading={assignAgent.isPending}>
        Reasignar
      </Button>
      <Button size="sm" variant="outline" color="neutral" onClick={onDone} disabled={assignAgent.isPending}>
        Cancelar
      </Button>
    </div>
  );
}

/**
 * Al llegar al límite de propiedades del plan (las archivadas no cuentan): qué pasa y qué hacer.
 * La API igual responde 403 `plan_limit` si alguien crea una de más.
 */
function LimitPanel({
  open,
  onClose,
  limit,
  used,
  plan,
  canViewPlan,
  onShowAvailable,
}: {
  open: boolean;
  onClose: () => void;
  limit: number | null;
  used: number;
  plan: string | null;
  canViewPlan: boolean;
  onShowAvailable: () => void;
}) {
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      label="Límite del plan"
      title="Llegaste al límite de tu plan"
      footer={
        <Button variant="outline" color="neutral" onClick={onClose}>
          Entendido
        </Button>
      }
    >
      <p className="mt-6 text-sm text-tinta-2">
        {plan ? `Tu plan ${plan}` : "Tu cuenta"} permite <span className="cifra">{limit}</span> propiedades y ya administras{" "}
        <span className="cifra">{used}</span>. Archiva las que ya no administras (no cuentan para el límite) o escribe a Nua para
        ampliar el cupo.
      </p>
      <ul className="mt-6 space-y-2 text-sm">
        <li>
          <button type="button" className={cn(linkClasses, "tactil-sobre")} onClick={onShowAvailable}>
            Ver las disponibles, para archivar las que ya no administras
          </button>
        </li>
        {canViewPlan ? (
          <li>
            <Link to="/dashboard/configuracion/plan" className={linkClasses}>
              Ver tu plan y uso
            </Link>
          </li>
        ) : null}
      </ul>
    </SidePanel>
  );
}

/** "Administras 24 propiedades de 14 propietarios. 21 están arrendadas y 3 disponibles; Av. Matta 820 lleva 23 días sin arrendatario." */
function PortfolioSentence({
  summary,
  unassigned = 0,
  onUnassigned,
  quota,
}: {
  summary: PropertySummary;
  unassigned?: number;
  onUnassigned?: () => void;
  /** Persona natural: el cupo del plan va en la frase (como en el mockup). */
  quota?: { limit: number; plan: string | null };
}) {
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
      {quota ? (
        <>
          {" "}
          Tu plan{quota.plan ? ` ${quota.plan}` : ""} permite <span className="cifra">{quota.limit}</span>; las archivadas no
          cuentan.
        </>
      ) : null}
      {unassigned > 0 ? (
        <>
          {" "}
          <span className="text-ladrillo">
            {capitalize(
              countWords(unassigned, "no tiene", "no tienen", {
                feminine: true,
              }),
            )}{" "}
            corredor a cargo
          </span>
          :{" "}
          <button type="button" className={cn(linkClasses, "tactil-sobre")} onClick={onUnassigned}>
            asígnalas
          </button>
          .
        </>
      ) : null}
    </>
  );
}

function PropertyRow({
  property: p,
  today,
  uf,
  onOpen,
  meId,
  agentColumn = false,
  selection,
}: {
  property: Property;
  today: string;
  uf?: number | null;
  onOpen: () => void;
  meId?: PublicId;
  agentColumn?: boolean;
  selection?: { checked: boolean; onChange: (on: boolean) => void };
}) {
  const agent = p.agent_detail;
  const agentText = agent ? (
    <>
      {agent.full_name}
      {agent.id === meId ? <span className="text-xs text-tinta-3"> (tú)</span> : null}
    </>
  ) : (
    <span className="text-ladrillo">Sin corredor a cargo</span>
  );
  const rental = p.current_rental;
  let status: React.ReactNode;
  if (p.archived_at) {
    status = (
      <>
        <span className="text-tinta-3">Archivada</span>
        <div className="mt-0.5 text-xs text-tinta-3">{formatMediumDate(p.archived_at.slice(0, 10))}</div>
      </>
    );
  } else if (rental) {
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
      {selection ? (
        // La casilla no abre la ficha: su clic no sube hasta la fila.
        <TD className="!pr-2" onClick={(e) => e.stopPropagation()}>
          <Checkbox
            aria-label={`Seleccionar ${propertyAddress(p)}`}
            checked={selection.checked}
            onChange={(e) => selection.onChange(e.target.checked)}
          />
        </TD>
      ) : null}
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
          {agentColumn ? <span className="xl:hidden"> · {agentText}</span> : null}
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
      {agentColumn ? <TD className="hidden whitespace-nowrap text-tinta-2 xl:table-cell">{agentText}</TD> : null}
      <TD>{status}</TD>
      <TD align="right" className="cifra hidden whitespace-nowrap sm:table-cell">
        {formatPropertyValue(p, uf)}
      </TD>
    </TR>
  );
}
