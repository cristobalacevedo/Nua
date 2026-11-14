import React from "react";
import { useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  LeaderRow,
  Leaders,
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
  cn,
} from "../../components/ui";
import { useUrlPanel, useUrlState } from "../../hooks/useUrlState";
import { useAudit, useConsoleToday, useOrganizationOptions, useStaff, useStaffMe } from "../hooks";
import { AUDIT_ACTIONS, KIND, STAFF_ROLE, STATUS, auditAction } from "../labels";
import { when } from "../components/Shared";
import type { AuditEntry } from "../types";

const PAGE_SIZE = 25;

/** Grupos de acciones: el filtro usa el prefijo ("subscription.") o la acción exacta. */
const GROUPS: { prefix: string; label: string }[] = [
  { prefix: "auth.", label: "Ingresos" },
  { prefix: "organization.", label: "Corredoras" },
  { prefix: "subscription.", label: "Suscripciones" },
  { prefix: "user.", label: "Cuentas de corredoras" },
  { prefix: "plan.", label: "Planes" },
  { prefix: "staff.", label: "Staff" },
];

const FIELD_LABELS: Record<string, string> = {
  rut: "RUT",
  display_name: "Nombre de fantasía",
  legal_name: "Razón social",
  first_names: "Nombres",
  last_names: "Apellidos",
  business_activity: "Giro",
  legal_representative_name: "Representante legal",
  legal_representative_rut: "RUT del representante",
  street: "Calle",
  street_number: "Número",
  unit: "Oficina",
  town: "Comuna",
  phone: "Teléfono",
  email: "Correo",
  billing_email: "Facturación",
  plan: "Plan",
  status: "Estado",
  kind: "Tipo",
  trial_days: "Días de prueba",
  trial_ends_at: "Prueba hasta",
  next_billing_date: "Próximo cobro",
  max_properties: "Propiedades",
  max_users: "Usuarios",
  max_storage_mb: "Almacenamiento (MB)",
  platform_role: "Rol",
  is_active: "Activa",
  titular: "Titular",
  new_titular: "Nuevo titular",
  previous_titular: "Titular anterior",
};

const show = (value: unknown, field = ""): string => {
  if (field === "status" && typeof value === "string" && value in STATUS) return STATUS[value as keyof typeof STATUS].label;
  if (field === "kind" && (value === "natural" || value === "legal")) return KIND[value];
  if (field === "platform_role" && typeof value === "string" && value in STAFF_ROLE) return STAFF_ROLE[value as keyof typeof STAFF_ROLE].label;
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "sí" : "no";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

function Changes({ changes }: { changes: Record<string, unknown> }) {
  const entries = Object.entries(changes ?? {});
  if (!entries.length) return <p className="mt-3 text-sm text-tinta-3">Sin cambios de datos.</p>;
  return (
    <Leaders className="mt-4 text-sm">
      {entries.map(([field, value]) => {
        const pair = value && typeof value === "object" && "before" in (value as object) && "after" in (value as object);
        const v = value as { before: unknown; after: unknown };
        return (
          <LeaderRow key={field} label={FIELD_LABELS[field] ?? field}>
            {pair ? (
              <>
                <span className="text-tinta-3 line-through decoration-linea">{show(v.before, field)}</span> → {show(v.after, field)}
              </>
            ) : (
              show(value, field)
            )}
          </LeaderRow>
        );
      })}
    </Leaders>
  );
}

function EntryPanel({ entry, today, onClose }: { entry: AuditEntry; today: string; onClose: () => void }) {
  const action = auditAction(entry.action);
  const h3 = "mt-10 border-t border-linea pt-3 text-base font-medium text-tinta";
  return (
    <SidePanel
      open
      onClose={onClose}
      label="Entrada de la auditoría"
      title={action.label}
      subtitle={
        <>
          {when(entry.created_at, today)} · {entry.actor ? entry.actor.full_name || entry.actor.email : "Nua (manage.py)"}
          {entry.actor_role ? ` · ${STAFF_ROLE[entry.actor_role].label}` : ""}
        </>
      }
      footer={
        <Button variant="outline" color="neutral" onClick={onClose}>
          Cerrar
        </Button>
      }
    >
      <Leaders className="mt-6 text-sm">
        <LeaderRow label="Acción" mono>{entry.action}</LeaderRow>
        {entry.organization ? <LeaderRow label="Corredora">{entry.organization.display_name}</LeaderRow> : null}
        {entry.target_type ? (
          <LeaderRow label="Sobre">
            {entry.target_type} <span className="cifra text-tinta-3">#{entry.target_id}</span>
          </LeaderRow>
        ) : null}
        {entry.ip ? <LeaderRow label="IP" mono>{entry.ip}</LeaderRow> : null}
      </Leaders>
      <h3 className={h3}>Qué cambió</h3>
      <Changes changes={entry.changes} />
      {entry.reason ? (
        <>
          <h3 className={h3}>Motivo</h3>
          <p className="mt-3 text-sm text-tinta-2">{entry.reason}</p>
        </>
      ) : null}
      {entry.verification ? (
        <>
          <h3 className={h3}>Verificación de identidad</h3>
          <p className="mt-3 text-sm text-tinta-2">{entry.verification}</p>
        </>
      ) : null}
      <p className="mt-10 text-xs text-tinta-3">Las entradas de la auditoría no se editan ni se borran.</p>
    </SidePanel>
  );
}

/**
 * Auditoría de la consola (anexos/mockup/consola/auditoria.html): solo lectura, con filtros en la URL
 * (?corredora=ID, ?accion=, ?actor=ID, ?desde=, ?hasta=, ?pagina=) y el detalle con ?entrada=ID.
 */
export default function AuditPage(): React.ReactElement {
  const me = useStaffMe();
  const today = useConsoleToday();
  const isOwner = Boolean(me.data?.permissions.manage_staff);
  const staff = useStaff({ enabled: isOwner });
  const organizations = useOrganizationOptions();
  const [, setSearchParams] = useSearchParams();
  const [organization] = useUrlState("corredora", "");
  const [action] = useUrlState("accion", "");
  const [actor] = useUrlState("actor", "");
  const [from] = useUrlState("desde", "");
  const [to] = useUrlState("hasta", "");
  const [pageParam, setPage] = useUrlState("pagina", "1");
  const page = Math.max(1, Number(pageParam) || 1);
  const [entryParam, openEntry, closeEntry] = useUrlPanel("entrada");

  const audit = useAudit({
    organization: /^\d+$/.test(organization) ? organization : "",
    action,
    actor: /^\d+$/.test(actor) ? actor : "",
    from,
    to,
    page,
  });
  const rows = audit.data?.results ?? [];
  const count = audit.data?.count ?? 0;
  const entry = rows.find((e) => String(e.id) === entryParam);
  const filtered = Boolean(organization || action || actor || from || to);

  const setFilter = (key: string, value: string) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        next.delete("pagina");
        return next;
      },
      { replace: true },
    );
  const clear = () => setSearchParams(new URLSearchParams(), { replace: true });

  return (
    <>
      <PageIntro eyebrow="Registro de la consola" title="Auditoría" titleId="t-pagina">
        Cada acción del staff queda aquí con quién, cuándo, qué cambió y el motivo. Las entradas no se editan ni se borran.
      </PageIntro>

      <section className="mt-14" aria-labelledby="t-lista">
        <SectionHeader
          id="t-lista"
          title="Entradas"
          aside={
            <>
              {count ? <span className="cifra text-tinta-3">{count.toLocaleString("es-CL")}</span> : null}
              {filtered ? (
                <button type="button" className="tactil text-tinta-2 underline decoration-linea underline-offset-4 hover:text-tinta" onClick={clear}>
                  Quitar filtros
                </button>
              ) : null}
            </>
          }
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_9.5rem_9.5rem]">
          <Select aria-label="Corredora" value={organization} onChange={(e) => setFilter("corredora", e.target.value)}>
            <option value="">Todas las corredoras</option>
            {(organizations.data ?? []).map((o) => (
              <option key={o.id} value={o.id}>
                {o.display_name}
              </option>
            ))}
          </Select>
          <Select aria-label="Acción" value={action} onChange={(e) => setFilter("accion", e.target.value)}>
            <option value="">Todas las acciones</option>
            {GROUPS.map((group) => (
              <optgroup key={group.prefix} label={group.label}>
                <option value={group.prefix}>{group.label}: todas</option>
                {Object.entries(AUDIT_ACTIONS)
                  .filter(([key]) => key.startsWith(group.prefix))
                  .map(([key, value]) => (
                    <option key={key} value={key}>
                      {value.label}
                    </option>
                  ))}
              </optgroup>
            ))}
          </Select>
          <Select aria-label="Staff" value={actor} onChange={(e) => setFilter("actor", e.target.value)}>
            <option value="">Todo el staff</option>
            {isOwner
              ? (staff.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {`${s.first_name} ${s.last_name}`.trim() || s.email}
                    {s.id === me.data?.id ? " (tú)" : ""}
                  </option>
                ))
              : me.data
                ? <option value={me.data.id}>Solo yo</option>
                : null}
          </Select>
          <TextField aria-label="Desde" type="date" value={from} max={to || today} onChange={(e) => setFilter("desde", e.target.value)} />
          <TextField aria-label="Hasta" type="date" value={to} min={from || undefined} max={today} onChange={(e) => setFilter("hasta", e.target.value)} />
        </div>

        <div className="mt-3">
          {audit.isError ? (
            <Alert severity="error" className="my-6">
              No se pudo cargar la auditoría. Intenta de nuevo en unos segundos.
            </Alert>
          ) : audit.isLoading ? (
            <LoadingBlock />
          ) : (
            <Table className={cn(audit.isPlaceholderData && "opacity-60")}>
              <caption className="sr-only">Entradas de la auditoría. Selecciona una para ver el detalle.</caption>
              <THead>
                <tr className="text-left">
                  <TH className="w-36">Cuándo</TH>
                  <TH>Acción</TH>
                  <TH className="hidden sm:table-cell">Staff</TH>
                  <TH className="hidden lg:table-cell">Motivo</TH>
                </tr>
              </THead>
              <TBody>
                {rows.length ? (
                  rows.map((e) => {
                    const a = auditAction(e.action);
                    return (
                      <TR key={e.id} onClick={() => openEntry(e.id)}>
                        <TD className="whitespace-nowrap text-tinta-2">{when(e.created_at, today)}</TD>
                        <TD>
                          <button type="button" className={cn("text-left decoration-linea underline-offset-4 hover:underline", a.signal && "text-ladrillo")}
                            onClick={(ev) => { ev.stopPropagation(); openEntry(e.id); }}>
                            {a.label}
                          </button>
                          {e.organization ? <div className="mt-0.5 text-xs text-tinta-3">{e.organization.display_name}</div> : null}
                        </TD>
                        <TD className="hidden text-tinta-2 sm:table-cell">
                          {e.actor ? e.actor.full_name || e.actor.email : "Nua (manage.py)"}
                          {e.actor_role ? <div className="mt-0.5 text-xs text-tinta-3">{STAFF_ROLE[e.actor_role].label}</div> : null}
                        </TD>
                        <TD className="hidden max-w-[22rem] truncate text-tinta-2 lg:table-cell" title={e.reason || undefined}>
                          {e.reason || <span className="text-tinta-3">—</span>}
                        </TD>
                      </TR>
                    );
                  })
                ) : (
                  <TableEmptyRow colSpan={4}>{filtered ? "No hay entradas con esos filtros." : "Todavía no hay entradas."}</TableEmptyRow>
                )}
              </TBody>
            </Table>
          )}
        </div>
        {count > PAGE_SIZE ? (
          <Pagination page={page - 1} count={count} rowsPerPage={PAGE_SIZE} onPageChange={(p) => setPage(String(p + 1))} />
        ) : null}
      </section>

      {entry ? <EntryPanel entry={entry} today={today} onClose={closeEntry} /> : null}
    </>
  );
}
