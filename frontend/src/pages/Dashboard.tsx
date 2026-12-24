import React from "react";
import { Link } from "react-router-dom";
import {
  Alert,
  Button,
  FilterTabs,
  Highlight,
  LeaderRow,
  Leaders,
  LoadingBlock,
  Money,
  MonthRuler,
  PageIntro,
  SectionHeader,
  Select,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
  TableEmptyRow,
  TotalLine,
  buttonClasses,
  cn,
  linkClasses,
  signalLinkClasses,
  RiskMeter,
  toRiskLevel,
} from "../components/ui";
import { CashflowBars } from "../components/dashboard/CashflowBars";
import { MovementList } from "../components/dashboard/Movements";
import { PendingSection } from "../components/dashboard/Pending";
import { RentalSheet } from "../components/rental/RentalSheet";
import { useDashboard } from "../hooks/useDashboard";
import { useMe, writeAccess } from "../hooks/useMe";
import { useAgents } from "../hooks/useUsers";
import { useUrlPanel, useUrlState } from "../hooks/useUrlState";
import { useUIStore } from "../store/useUIStore";
import { addDays, dueLabel, formatShortDate, formatWeekdayDate, monthNameFromISO } from "../utils/dates";
import { formatAddress, formatMoney } from "../utils/formatters";
import { scrollToSection } from "../utils/motion";
import { capitalize, countWords, numberWord } from "../utils/text";
import type { DashboardStats, Receivable } from "../types/api";
import { parsePublicId } from "../utils/publicId";

type Filter = "todo" | "atrasados" | "semana";
const FILTERS: Filter[] = ["todo", "atrasados", "semana"];

/**
 * Resumen del mes con el diseño "Libro" (anexos/mockup/libro/resumen.html): frase del mes, regla de
 * lo recaudado, cuotas por cobrar, cartera, pendientes, movimientos y los últimos 12 meses.
 * Todo sale de GET api/dashboard-stats/ (B2), calculado con el "hoy" de la zona del usuario.
 *
 * En una persona jurídica, quien ve toda la cartera puede mirar el mes de un corredor a cargo
 * (?corredor=ID, plan de la consola 4.5).
 */
export default function Dashboard(): React.ReactElement {
  const me = useMe().data;
  const agentFilter = me?.organization?.kind === "legal" && Boolean(me?.permissions.see_all_properties);
  const [agentParam] = useUrlState("corredor", "");
  const agent = agentFilter ? (parsePublicId(agentParam) ?? "") : "";
  const { data, isLoading, isError, refetch, isFetching } = useDashboard(agent);

  if (isLoading) return <LoadingBlock />;
  if (isError || !data) {
    return (
      <Alert
        severity="error"
        title="No se pudo cargar el resumen"
        action={
          <Button size="sm" variant="outline" onClick={() => refetch()} disabled={isFetching}>
            Reintentar
          </Button>
        }
      >
        Revisa tu conexión e intenta de nuevo.
      </Alert>
    );
  }
  return <Summary stats={data} agentFilter={agentFilter} agent={agent} readOnlyReason={writeAccess(me).reason} />;
}

/** Elegir el corredor a cargo del Resumen: "Toda la corredora" o una persona del equipo. */
function AgentPicker({ agent }: { agent: string }) {
  const agents = useAgents();
  const me = useMe().data;
  const [, setAgent] = useUrlState("corredor", "");
  return (
    <div className="w-full sm:w-56">
      <Select aria-label="Ver el resumen de" value={agent} onChange={(e) => setAgent(e.target.value)}>
        <option value="">Toda la corredora</option>
        {(agents.data ?? []).map((a) => (
          <option key={a.id} value={a.id}>
            {a.full_name}
            {a.id === me?.id ? " (tú)" : ""}
          </option>
        ))}
      </Select>
    </div>
  );
}

function Summary({
  stats,
  agentFilter = false,
  agent = "",
  readOnlyReason = null,
}: {
  stats: DashboardStats;
  agentFilter?: boolean;
  agent?: string;
  /** Por qué no se puede registrar ni crear (cuenta en solo lectura o Invitado). */
  readOnlyReason?: string | null;
}) {
  const canWrite = !readOnlyReason;
  const showPending = useUIStore((s) => s.showCollectionAlert);
  const [filterParam, setFilter] = useUrlState("filtro", "todo");
  const filter: Filter = FILTERS.includes(filterParam as Filter) ? (filterParam as Filter) : "todo";

  // La ficha queda en la URL (?arriendo=12): un enlace la abre y "atrás" la cierra.
  const [rentalParam, openRental, closeRental] = useUrlPanel("arriendo");
  const rentalId = parsePublicId(rentalParam);

  const { kpis, receivables, today } = stats;
  const month = monthNameFromISO(today);
  const weekEnd = addDays(today, 6);
  const overdueRows = receivables.filter((r) => r.overdue);
  const overdueAmount = overdueRows.reduce((total, r) => total + r.amount, 0);
  const matches: Record<Filter, (r: Receivable) => boolean> = {
    todo: () => true,
    atrasados: (r) => r.overdue,
    semana: (r) => !r.overdue && r.due_date <= weekEnd,
  };
  const totals: Record<Filter, string> = {
    todo: `Total por cobrar en ${month}`,
    atrasados: "Total atrasado",
    semana: "Total que vence esta semana",
  };
  const empty: Record<Filter, string> = {
    todo: `No quedan cuotas por cobrar en ${month}.`,
    atrasados: "Ninguna cuota del mes está atrasada.",
    semana: "No vence ninguna cuota en los próximos siete días.",
  };
  const rows = receivables.filter(matches[filter]);

  const showOverdue = () => {
    setFilter("atrasados");
    scrollToSection("t-cobrar");
  };

  return (
    <>
      <PageIntro
        eyebrow={formatWeekdayDate(today)}
        title={capitalize(month)}
        titleId="t-mes"
        actions={
          <>
            {agentFilter ? <AgentPicker agent={agent} /> : null}
            {canWrite ? (
              <>
                <Link to="/dashboard/arriendos?nuevo=1" className={cn(linkClasses, "text-sm")}>
                  Nuevo arriendo
                </Link>
                <Link to="/dashboard/pagos" className={buttonClasses()}>
                  Registrar pago
                </Link>
              </>
            ) : null}
          </>
        }
      >
        <MonthSentence
          expected={kpis.total_expected}
          collected={kpis.total_collected}
          unpaid={receivables.length}
          overdue={overdueRows.length}
          onShowOverdue={showOverdue}
        />
        {readOnlyReason ? <span className="mt-2 block text-sm text-tinta-3">{readOnlyReason}</span> : null}
      </PageIntro>

      <MonthRuler className="mt-9" expected={kpis.total_expected} collected={kpis.total_collected} overdue={overdueAmount} />

      <div className="mt-16 grid gap-x-12 gap-y-14 lg:grid-cols-12">
        <section className="min-w-0 lg:col-span-8" aria-labelledby="t-cobrar">
          <SectionHeader
            id="t-cobrar"
            title="Por cobrar"
            aside={
              <FilterTabs<Filter>
                aria-label="Filtrar cuotas"
                value={filter}
                onChange={setFilter}
                options={FILTERS.map((value) => ({
                  value,
                  label: value === "todo" ? `Todo ${month}` : value === "atrasados" ? "Atrasados" : "Esta semana",
                  count: receivables.filter(matches[value]).length,
                }))}
              />
            }
          />
          <div className="mt-4">
            <Table>
              <caption className="sr-only">
                Cuotas de {month} sin pagar. Selecciona una fila para ver la ficha del arriendo.
              </caption>
              <THead>
                <tr className="text-left">
                  <TH>Vence</TH>
                  <TH>Propiedad</TH>
                  <TH className="hidden md:table-cell">Arrendatario</TH>
                  <TH className="hidden sm:table-cell">Riesgo</TH>
                  <TH align="right">Monto</TH>
                </tr>
              </THead>
              <TBody>
                {rows.length ? (
                  rows.map((r) => (
                    // El botón de la dirección da acceso con teclado; su clic sube hasta la fila.
                    <TR key={r.id} onClick={() => openRental(r.rental_id)}>
                      <TD className="whitespace-nowrap">
                        <div className={cn("cifra", r.overdue && "text-ladrillo")}>{formatShortDate(r.due_date)}</div>
                        <div className={cn("mt-0.5 text-xs", r.overdue ? "text-ladrillo" : "text-tinta-3")}>
                          {dueLabel(r.due_date, today)}
                        </div>
                      </TD>
                      <TD>
                        <button
                          type="button"
                          className="text-left decoration-linea underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
                        >
                          {formatAddress(r.property)}
                        </button>
                        <div className="mt-0.5 text-xs text-tinta-3">
                          {r.property.town}
                          <span className="md:hidden"> · {r.tenant.full_name}</span>
                        </div>
                      </TD>
                      <TD className="hidden text-tinta-2 md:table-cell">{r.tenant.full_name}</TD>
                      <TD className="hidden whitespace-nowrap sm:table-cell">
                        {r.risk_level ? <RiskMeter level={toRiskLevel(r.risk_level)} /> : <span className="text-tinta-3">—</span>}
                      </TD>
                      <TD align="right" className="whitespace-nowrap">
                        <Money amount={r.amount} />
                        {r.estimated ? <div className="mt-0.5 text-xs text-tinta-3">estimado, en UF</div> : null}
                        {r.late_fee_due ? (
                          <div className="mt-0.5 text-xs text-tinta-3">+ {formatMoney(r.late_fee_due)} de multa</div>
                        ) : null}
                      </TD>
                    </TR>
                  ))
                ) : (
                  <TableEmptyRow colSpan={5}>{empty[filter]}</TableEmptyRow>
                )}
              </TBody>
            </Table>
          </div>
          <TotalLine label={totals[filter]} value={<Money amount={rows.reduce((total, r) => total + r.amount, 0)} />} />
        </section>

        <aside className="space-y-14 lg:col-span-4">
          <section aria-labelledby="t-cartera">
            <SectionHeader
              id="t-cartera"
              title="Cartera"
              aside={
                <Link to="/dashboard/propiedades" className={cn(linkClasses, "text-tinta-2")}>
                  Ver propiedades
                </Link>
              }
            />
            <Leaders className="mt-4">
              <LeaderRow label="Propiedades" labelClassName="text-tinta-2" mono>
                {kpis.total_properties}
              </LeaderRow>
              <LeaderRow label="Arrendadas" labelClassName="text-tinta-2" mono>
                {kpis.rented_properties}
              </LeaderRow>
              <LeaderRow label="Disponibles" labelClassName="text-tinta-2" mono>
                {kpis.available_properties}
              </LeaderRow>
              <LeaderRow label="Ocupación" labelClassName="text-tinta-2" mono>
                {kpis.occupancy_rate.toLocaleString("es-CL", {
                  maximumFractionDigits: 1,
                })}
                &nbsp;%
              </LeaderRow>
              <LeaderRow label="Propietarios" labelClassName="text-tinta-2" mono>
                {kpis.total_landlords}
              </LeaderRow>
            </Leaders>
          </section>
          {/* Preferencia "Recordatorio de cobranza en el resumen" (Configuración → Preferencias). */}
          {showPending ? <PendingSection pending={stats.pending} today={today} onOpenRental={openRental} /> : null}
        </aside>
      </div>

      <div className="mt-16 grid gap-x-12 gap-y-14 lg:grid-cols-12">
        <section className="min-w-0 lg:col-span-8" aria-labelledby="t-mov">
          <SectionHeader
            id="t-mov"
            title="Movimientos"
            aside={
              <Link to="/dashboard/pagos" className={cn(linkClasses, "text-tinta-2")}>
                Ver pagos
              </Link>
            }
          />
          <MovementList movements={stats.movements} onOpenRental={openRental} />
        </section>
        <section className="lg:col-span-4" aria-labelledby="t-doce">
          <SectionHeader id="t-doce" title="Últimos 12 meses" />
          <CashflowBars months={stats.cashflow_chart} />
        </section>
      </div>

      <RentalSheet rentalId={rentalId} onClose={closeRental} today={today} />
    </>
  );
}

/** "Llevas recaudado $X de los $Y que se esperan este mes. Quedan dos arriendos por cobrar y uno ya está atrasado." */
function MonthSentence({
  expected,
  collected,
  unpaid,
  overdue,
  onShowOverdue,
}: {
  expected: number;
  collected: number;
  unpaid: number;
  overdue: number;
  onShowOverdue: () => void;
}) {
  if (expected === 0) return <>No hay cuotas que venzan este mes.</>;
  const remaining = `${unpaid === 1 ? "Queda" : "Quedan"} ${countWords(unpaid, "arriendo", "arriendos")} por cobrar`;
  let lateText = "";
  if (overdue === 1) lateText = unpaid === 1 ? "ya está atrasado" : "uno ya está atrasado";
  else if (overdue > 1) lateText = overdue === unpaid ? "todos ya están atrasados" : `${numberWord(overdue)} ya están atrasados`;

  return (
    <>
      {collected >= expected ? (
        <>
          Ya recaudaste <Highlight>{formatMoney(collected)}</Highlight>, todo lo que se esperaba este mes.
        </>
      ) : (
        <>
          Llevas recaudado <Highlight>{formatMoney(collected)}</Highlight> de los {formatMoney(expected)} que se esperan este mes.
        </>
      )}
      {unpaid > 0 ? (
        overdue > 0 ? (
          <>
            {" "}
            {remaining} y{" "}
            <button type="button" className={signalLinkClasses} onClick={onShowOverdue}>
              {lateText}
            </button>
            .
          </>
        ) : (
          <>
            {" "}
            {remaining}, {unpaid === 1 ? "sin atraso" : "ninguno atrasado"}.
          </>
        )
      ) : null}
    </>
  );
}
