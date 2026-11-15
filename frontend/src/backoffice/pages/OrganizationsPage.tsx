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
  cn,
} from "../../components/ui";
import { useDebounce } from "../../hooks/useDebounce";
import { useUrlPanel, useUrlState } from "../../hooks/useUrlState";
import { formatDayMonth, formatShortDate } from "../../utils/dates";
import { capitalize, countWords } from "../../utils/text";
import { useConsoleToday, useOrganizations, usePlans, useStaffMe, useSummary } from "../hooks";
import { STATUS, STATUS_CLASS, formatUf } from "../labels";
import { NewOrganizationPanel } from "../components/NewOrganizationPanel";
import { OrganizationSheet } from "../components/OrganizationSheet";
import { UsageBar, when } from "../components/Shared";
import type { EffectiveStatus, OrganizationRow } from "../types";

const PAGE_SIZE = 25;

/** ?estado= en español → estado efectivo de la API. */
const FILTERS = {
  todas: { label: "Todas", status: "" },
  prueba: { label: "En prueba", status: "trial" },
  vencidas: { label: "Prueba vencida", status: "trial_expired" },
  "al-dia": { label: "Al día", status: "active" },
  morosas: { label: "Morosas", status: "past_due" },
  suspendidas: { label: "Suspendidas", status: "suspended" },
  canceladas: { label: "Canceladas", status: "cancelled" },
} as const;
type Filter = keyof typeof FILTERS;

/** ?tipo= en español → tipo de la API. */
const KINDS: Record<string, "natural" | "legal"> = { natural: "natural", juridica: "legal" };

function StatusCell({ org, today }: { org: OrganizationRow; today: string }) {
  const s = org.subscription;
  const status = (s?.effective_status ?? "none") as EffectiveStatus;
  let detail = "";
  if (status === "trial" && s?.trial_ends_at) detail = `hasta el ${formatDayMonth(s.trial_ends_at)}`;
  if (status === "trial_expired" && s?.trial_ends_at) detail = `venció el ${formatDayMonth(s.trial_ends_at)} · solo lectura`;
  if (status === "active" && s?.next_billing_date) detail = `próximo cobro ${formatShortDate(s.next_billing_date)}`;
  if (status === "suspended") detail = "solo lectura";
  return (
    <>
      <span className={STATUS_CLASS[STATUS[status].tone]}>{STATUS[status].label}</span>
      {detail ? <div className="mt-0.5 text-xs text-tinta-3">{detail}</div> : null}
    </>
  );
}

/**
 * Corredoras de la consola (anexos/mockup/consola/corredoras.html): lista con filtros en la URL
 * (?estado=, ?tipo=, ?plan=, ?q=, ?pagina=), ficha con ?corredora=ID y alta con ?nueva=1.
 */
export default function OrganizationsPage(): React.ReactElement {
  const me = useStaffMe();
  const today = useConsoleToday();
  const canWrite = Boolean(me.data?.permissions.write);
  const summary = useSummary();
  const plans = usePlans();
  const [, setSearchParams] = useSearchParams();
  const [filterParam] = useUrlState("estado", "todas");
  const filter: Filter = filterParam in FILTERS ? (filterParam as Filter) : "todas";
  const [kindParam] = useUrlState("tipo", "");
  const [planParam] = useUrlState("plan", "");
  const [search] = useUrlState("q", "");
  const [pageParam, setPage] = useUrlState("pagina", "1");
  const page = Math.max(1, Number(pageParam) || 1);
  const [orgParam, openOrg, closeOrg] = useUrlPanel("corredora");
  const [newParam, openNew, closeNew] = useUrlPanel("nueva");
  const orgId = /^\d+$/.test(orgParam) ? Number(orgParam) : null;

  const list = useOrganizations({
    search,
    kind: KINDS[kindParam] ?? "",
    status: FILTERS[filter].status,
    plan: /^\d+$/.test(planParam) ? planParam : "",
    page,
  });

  // Cambia un filtro y vuelve a la primera página, sin agregar pasos al historial.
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

  // Al dar de alta, el formulario se cambia por la ficha de la corredora nueva.
  const showCreated = (id: number) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("nueva");
        next.set("corredora", String(id));
        return next;
      },
      { replace: true },
    );

  const counts = summary.data?.organizations;
  const countFor = (f: Filter): number | undefined => {
    if (!counts) return undefined;
    if (f === "todas") return counts.total + counts.cancelled;
    if (f === "canceladas") return counts.cancelled;
    return counts.by_status[FILTERS[f].status as EffectiveStatus] ?? 0;
  };
  const rows = list.data?.results ?? [];
  const count = list.data?.count ?? 0;
  const filtered = Boolean(search || kindParam || planParam || filter !== "todas");
  const listMrr = rows.filter((o) => o.subscription?.effective_status === "active").reduce((sum, o) => sum + Number(o.subscription!.plan.price_uf), 0);

  return (
    <>
      <PageIntro
        eyebrow="Suscripciones a Nua"
        title="Corredoras"
        titleId="t-pagina"
        actions={canWrite ? <Button onClick={() => openNew("1")}>Nueva corredora</Button> : null}
      >
        {counts ? (
          <>
            <Highlight>{capitalize(countWords(counts.total, "corredora tiene", "corredoras tienen", { feminine: true }))}</Highlight> acceso:{" "}
            {countWords(counts.by_kind.natural ?? 0, "persona natural", "personas naturales", { feminine: true })} y{" "}
            {countWords(counts.by_kind.legal ?? 0, "jurídica", "jurídicas", { feminine: true })}. Administran{" "}
            {countWords(summary.data!.totals.properties, "propiedad", "propiedades", { feminine: true })} con{" "}
            {countWords(summary.data!.totals.users, "usuario", "usuarios")}. La consola ve sus cuentas, no sus carteras.
          </>
        ) : null}
      </PageIntro>

      <section className="mt-14" aria-labelledby="t-lista">
        <SectionHeader
          id="t-lista"
          title="Suscripciones"
          aside={
            <FilterTabs
              aria-label="Filtrar por estado"
              value={filter}
              onChange={(value) => setListParam("estado", value, "todas")}
              options={(Object.keys(FILTERS) as Filter[]).map((value) => ({ value, label: FILTERS[value].label, count: countFor(value) }))}
            />
          }
        />
        <div className="mt-4 flex flex-wrap gap-3">
          <div className="w-full sm:w-80">
            <TextField
              type="search"
              aria-label="Buscar corredoras"
              placeholder="Buscar por nombre, razón social o RUT"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="w-full sm:w-48">
            <Select aria-label="Tipo de corredora" value={kindParam in KINDS ? kindParam : ""} onChange={(e) => setListParam("tipo", e.target.value)}>
              <option value="">Ambos tipos</option>
              <option value="natural">Persona natural</option>
              <option value="juridica">Persona jurídica</option>
            </Select>
          </div>
          <div className="w-full sm:w-56">
            <Select aria-label="Plan" value={planParam} onChange={(e) => setListParam("plan", e.target.value)}>
              <option value="">Todos los planes</option>
              {(plans.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.is_offered ? "" : " (no disponible)"}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="mt-3">
          {list.isError ? (
            <Alert severity="error" className="my-6">
              No se pudieron cargar las corredoras. Intenta de nuevo en unos segundos.
            </Alert>
          ) : list.isLoading ? (
            <LoadingBlock />
          ) : (
            <Table className={cn(list.isPlaceholderData && "opacity-60")}>
              <caption className="sr-only">Corredoras suscritas. Selecciona una fila para ver la ficha.</caption>
              <THead>
                <tr className="text-left">
                  <TH>Corredora</TH>
                  <TH className="hidden md:table-cell">Plan</TH>
                  <TH>Estado</TH>
                  <TH className="hidden sm:table-cell">Propiedades</TH>
                  <TH className="hidden lg:table-cell">Usuarios</TH>
                  <TH align="right" className="hidden lg:table-cell">
                    Última actividad
                  </TH>
                </tr>
              </THead>
              <TBody>
                {rows.length ? (
                  rows.map((org) => {
                    const plan = org.subscription?.plan;
                    const cancelled = org.subscription?.effective_status === "cancelled";
                    return (
                      <TR key={org.id} onClick={() => openOrg(org.id)}>
                        <TD>
                          <button
                            type="button"
                            className="text-left decoration-linea underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento"
                            onClick={(e) => {
                              e.stopPropagation();
                              openOrg(org.id);
                            }}
                          >
                            {org.display_name}
                          </button>
                          <div className="mt-0.5 text-xs text-tinta-3">
                            <span className="cifra">{org.rut}</span> · {org.kind === "natural" ? "natural" : "jurídica"}
                            {plan ? <span className="md:hidden"> · {plan.name}</span> : null}
                          </div>
                        </TD>
                        <TD className="hidden whitespace-nowrap text-tinta-2 md:table-cell">
                          {plan ? (
                            <>
                              {plan.name}
                              <div className="mt-0.5 text-xs text-tinta-3">{formatUf(plan.price_uf)} al mes</div>
                            </>
                          ) : (
                            "—"
                          )}
                        </TD>
                        <TD className="whitespace-nowrap">
                          <StatusCell org={org} today={today} />
                        </TD>
                        <TD className="hidden sm:table-cell">
                          {!org.usage ? (
                            <span className="text-tinta-3">—</span>
                          ) : cancelled ? (
                            <span className="text-tinta-3">{org.usage.archived_properties} archivadas</span>
                          ) : (
                            <UsageBar used={org.usage.active_properties} limit={org.limits.properties} label={`Propiedades de ${org.display_name}`} />
                          )}
                        </TD>
                        <TD className="hidden lg:table-cell">
                          {cancelled || !org.usage ? (
                            <span className="text-tinta-3">—</span>
                          ) : org.kind === "natural" ? (
                            <>
                              <span className="cifra">1</span> <span className="text-tinta-3">· titular</span>
                            </>
                          ) : (
                            <UsageBar used={org.usage.users} limit={org.limits.users} label={`Usuarios de ${org.display_name}`} />
                          )}
                        </TD>
                        <TD align="right" className="hidden whitespace-nowrap text-tinta-2 lg:table-cell">
                          {when(org.usage?.last_activity, today)}
                        </TD>
                      </TR>
                    );
                  })
                ) : (
                  <TableEmptyRow colSpan={6}>
                    {filtered ? "No hay corredoras que coincidan con la búsqueda." : "Todavía no hay corredoras."}
                  </TableEmptyRow>
                )}
              </TBody>
            </Table>
          )}
        </div>
        {count > PAGE_SIZE ? (
          <Pagination page={page - 1} count={count} rowsPerPage={PAGE_SIZE} onPageChange={(p) => setPage(String(p + 1))} />
        ) : null}
        <div className="mt-4 flex items-baseline justify-end gap-6 text-sm">
          <span className="text-tinta-3">Ingreso mensual de la lista (al día)</span>
          <span className="cifra border-b-[3px] border-double border-acento-vivo pb-px font-medium">{formatUf(listMrr)}</span>
        </div>
      </section>

      {orgId != null ? <OrganizationSheet id={orgId} onClose={closeOrg} canWrite={canWrite} today={today} /> : null}
      {newParam && canWrite ? <NewOrganizationPanel onClose={closeNew} onOpen={showCreated} /> : null}
    </>
  );
}
