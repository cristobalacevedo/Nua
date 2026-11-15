import React from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Alert,
  Highlight,
  LeaderRow,
  Leaders,
  LoadingBlock,
  PageIntro,
  SectionHeader,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
  TableEmptyRow,
  buttonClasses,
  linkClasses,
} from "../../components/ui";
import { formatMediumDate, formatWeekdayDate, monthNameFromISO } from "../../utils/dates";
import { capitalize, countWords, numberWord } from "../../utils/text";
import { useStaffMe, useSummary } from "../hooks";
import { KIND, STAFF_ROLE, attentionText, auditAction, formatUf } from "../labels";
import { when } from "../components/Shared";
import type { AttentionItem, Summary } from "../types";

function attentionDetail(item: AttentionItem): string {
  if (item.kind === "property_limit" || item.kind === "user_limit") return `${item.used} de ${item.limit}`;
  if (item.kind === "inactive") return item.date ? `último ingreso ${formatMediumDate(item.date.slice(0, 10))}` : "nadie ha ingresado";
  if (item.kind === "trial_ending") return item.date ? `vence el ${formatMediumDate(item.date)}` : "";
  return item.date ? `desde el ${formatMediumDate(item.date.slice(0, 10))}` : "";
}

/** La frase del mes: cuántas corredoras hay en cada estado y el ingreso mensual recurrente. */
function Sentence({ data }: { data: Summary }) {
  const { total, by_status } = data.organizations;
  // Solo los estados que tienen corredoras, en palabras: "dos al día, una en prueba y una morosa".
  const parts = (
    [
      ["active", "al día", "al día"],
      ["trial", "en prueba", "en prueba"],
      ["trial_expired", "con la prueba vencida", "con la prueba vencida"],
      ["past_due", "morosa", "morosas"],
      ["suspended", "suspendida", "suspendidas"],
    ] as const
  )
    .map(([key, one, many]) => ({ key, n: by_status[key] ?? 0, one, many }))
    .filter((p) => p.n > 0);
  const signal = (key: string) => key === "past_due" || key === "suspended" || key === "trial_expired";
  const owed = Number(data.mrr_uf.past_due) > 0;
  return (
    <>
      Nua tiene <Highlight>{countWords(total, "corredora", "corredoras", { feminine: true })}</Highlight>
      {parts.length === 1 && parts[0].n === total && total > 1 ? (
        <>, todas {parts[0].many}</>
      ) : parts.length ? (
        <>
          :{" "}
          {parts.map((p, i) => (
            <React.Fragment key={p.key}>
              {i ? (i === parts.length - 1 ? " y " : ", ") : null}
              <span className={signal(p.key) ? "text-ladrillo" : undefined}>
                {numberWord(p.n, { feminine: true, pronoun: true })} {p.n === 1 ? p.one : p.many}
              </span>
            </React.Fragment>
          ))}
        </>
      ) : null}
      . El ingreso mensual recurrente es <Highlight>{formatUf(data.mrr_uf.active)}</Highlight>
      {owed ? (
        <>
          {" "}
          y hay <span className="text-ladrillo">{formatUf(data.mrr_uf.past_due)}</span> por cobrar
        </>
      ) : null}
      .
    </>
  );
}

/** Resumen de la consola (anexos/mockup/consola/resumen.html). */
export default function SummaryPage(): React.ReactElement {
  const summary = useSummary();
  const me = useStaffMe();
  const navigate = useNavigate();
  if (summary.isLoading) return <LoadingBlock />;
  if (summary.isError || !summary.data) return <Alert severity="error">No se pudo cargar el resumen. Intenta de nuevo.</Alert>;
  const data = summary.data;
  const mrr = { active: Number(data.mrr_uf.active), past_due: Number(data.mrr_uf.past_due), trial: Number(data.mrr_uf.trial) };
  const total = mrr.active + mrr.past_due + mrr.trial || 1;

  return (
    <>
      <PageIntro
        eyebrow={formatWeekdayDate(data.today)}
        title={capitalize(monthNameFromISO(data.today))}
        titleId="t-mes"
        actions={
          me.data?.permissions.write ? (
            <Link to="/corredoras?nueva=1" className={buttonClasses()}>
              Nueva corredora
            </Link>
          ) : null
        }
      >
        <Sentence data={data} />
      </PageIntro>

      <figure className="mt-9">
        <figcaption className="sr-only">Ingreso mensual recurrente en UF según el estado de la suscripción.</figcaption>
        <div className="flex h-[3px] w-full gap-[3px]" aria-hidden="true">
          <span className="h-full bg-acento-vivo" style={{ width: `${(mrr.active / total) * 100}%` }} />
          <span className="h-full bg-ladrillo" style={{ width: `${(mrr.past_due / total) * 100}%` }} />
          <span className="h-px self-end bg-tinta-3" style={{ width: `${(mrr.trial / total) * 100}%` }} />
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-4 text-sm">
          <div>
            <dt className="text-tinta-3">Al día</dt>
            <dd className="cifra mt-0.5">{formatUf(mrr.active)}</dd>
          </div>
          <div>
            <dt className="text-ladrillo">Morosas</dt>
            <dd className="cifra mt-0.5">{formatUf(mrr.past_due)}</dd>
          </div>
          <div className="text-right">
            <dt className="text-tinta-3">En prueba</dt>
            <dd className="cifra mt-0.5">{formatUf(mrr.trial)}</dd>
          </div>
        </dl>
      </figure>

      <div className="mt-16 grid gap-x-12 gap-y-14 lg:grid-cols-12">
        <section className="min-w-0 lg:col-span-8" aria-labelledby="t-atencion">
          <SectionHeader id="t-atencion" title="Requieren atención" aside={<span className="cifra text-sm text-tinta-3">{data.attention.length}</span>} />
          <Table className="mt-4">
            <caption className="sr-only">Corredoras que requieren atención. Selecciona una fila para abrir su ficha.</caption>
            <THead>
              <tr>
                <TH>Corredora</TH>
                <TH>Qué pasa</TH>
                <TH align="right" className="hidden sm:table-cell">
                  Plan
                </TH>
              </tr>
            </THead>
            <TBody>
              {data.attention.length ? (
                data.attention.map((item, i) => {
                  const text = attentionText(item);
                  return (
                    <TR key={`${item.organization.id}-${item.kind}-${i}`} onClick={() => navigate(`/corredoras?corredora=${item.organization.id}`)}>
                      <TD>
                        <Link to={`/corredoras?corredora=${item.organization.id}`} className="decoration-linea underline-offset-4 hover:underline">
                          {item.organization.display_name}
                        </Link>
                        <div className="mt-0.5 text-xs text-tinta-3">{KIND[item.organization.kind]}</div>
                      </TD>
                      <TD>
                        <span className={text.signal ? "text-ladrillo" : undefined}>{text.what}</span>
                        <div className="mt-0.5 text-xs text-tinta-3">{attentionDetail(item)}</div>
                      </TD>
                      <TD align="right" className="hidden whitespace-nowrap text-tinta-2 sm:table-cell">
                        {item.organization.plan ?? "—"}
                      </TD>
                    </TR>
                  );
                })
              ) : (
                <TableEmptyRow colSpan={3}>Nada requiere atención.</TableEmptyRow>
              )}
            </TBody>
          </Table>
        </section>

        <aside className="space-y-14 lg:col-span-4">
          <section aria-labelledby="t-corredoras">
            <SectionHeader id="t-corredoras" title="Corredoras" aside={<Link to="/corredoras" className={linkClasses}>Ver todas</Link>} />
            <Leaders className="mt-4">
              <LeaderRow label="Persona natural" mono>{data.organizations.by_kind.natural ?? 0}</LeaderRow>
              <LeaderRow label="Persona jurídica" mono>{data.organizations.by_kind.legal ?? 0}</LeaderRow>
              <LeaderRow label={`Altas de ${monthNameFromISO(data.today)}`}>
                {data.new_this_month.length
                  ? data.new_this_month.map((o, i) => (
                      <React.Fragment key={o.id}>
                        {i ? ", " : ""}
                        <Link to={`/corredoras?corredora=${o.id}`} className={linkClasses}>{o.display_name}</Link>
                      </React.Fragment>
                    ))
                  : "—"}
              </LeaderRow>
              <LeaderRow label="Canceladas" mono valueClassName="text-tinta-3">{data.organizations.cancelled}</LeaderRow>
              <LeaderRow label="Propiedades administradas" mono>{data.totals.properties.toLocaleString("es-CL")}</LeaderRow>
              <LeaderRow label="Usuarios activos" mono>{data.totals.users}</LeaderRow>
            </Leaders>
          </section>
          <section aria-labelledby="t-planes">
            <SectionHeader id="t-planes" title="Por plan" aside={<Link to="/planes" className={linkClasses}>Planes</Link>} />
            <Leaders className="mt-4">
              {data.by_plan.map((plan) => (
                <LeaderRow key={plan.id} label={plan.is_offered ? plan.name : `${plan.name} · no disponible`} mono>
                  {plan.subscriptions}
                </LeaderRow>
              ))}
            </Leaders>
          </section>
        </aside>
      </div>

      <section className="mt-16" aria-labelledby="t-actividad">
        <SectionHeader id="t-actividad" title="Actividad reciente" aside={<Link to="/auditoria" className={linkClasses}>Ver la auditoría</Link>} />
        <ol className="mt-2 text-sm">
          {data.recent_activity.map((entry) => {
            const action = auditAction(entry.action);
            return (
              <li key={entry.id} className="grid gap-x-6 gap-y-0.5 border-b border-linea-2 py-3 sm:grid-cols-[9rem_1fr]">
                <span className="text-tinta-3">{when(entry.created_at, data.today)}</span>
                <span>
                  <span className={action.signal ? "text-ladrillo" : undefined}>{action.label}</span>
                  {entry.organization ? (
                    <>
                      {" · "}
                      <Link to={`/corredoras?corredora=${entry.organization.id}`} className={linkClasses}>
                        {entry.organization.display_name}
                      </Link>
                    </>
                  ) : null}
                  <span className="mt-0.5 block text-xs text-tinta-3">
                    {entry.actor ? entry.actor.full_name || entry.actor.email : "Nua (manage.py)"}
                    {entry.actor_role ? ` · ${STAFF_ROLE[entry.actor_role].label}` : ""}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
