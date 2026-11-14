import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, LeaderRow, Leaders, LoadingBlock, SidePanel, cn, linkClasses, useToast } from "../../components/ui";
import { apiErrorMessage } from "../../utils/apiErrors";
import { addDays, addMonths, daysBetween, formatLongDate, formatMediumDate } from "../../utils/dates";
import { plural } from "../../utils/text";
import { useAudit, useOrganization, useOrganizationActions, useOrganizationUsers, usePlans } from "../hooks";
import { AGENCY_ROLE, KIND, STATUS, STATUS_CLASS, auditAction, formatUf } from "../labels";
import type { EffectiveStatus, OneTimeLink, OrganizationDetail, SubscriptionAction, TeamMember } from "../types";
import { ActionPanel, type ActionField } from "./ActionPanel";
import { EditOrganizationPanel } from "./EditOrganizationPanel";
import { OneTimeLinkView, UsageBar, when } from "./Shared";

const MB = 1024 * 1024;
const formatMb = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toLocaleString("es-CL", { maximumFractionDigits: 1 })} GB` : `${Math.round(mb)} MB`);

type SheetAction =
  | { kind: "subscription"; action: SubscriptionAction }
  | { kind: "limits" | "convert" | "transfer" | "edit" }
  | { kind: "member"; operation: "reset-link" | "deactivate" | "activate"; member: TeamMember };

/** Acciones principales del pie según el estado (mockup, corredoras.html). */
const PRIMARY: Record<EffectiveStatus, { action: SubscriptionAction; label: string; tone?: "outline" | "danger" }[]> = {
  trial: [
    { action: "mark-paid", label: "Activar (primer pago)" },
    { action: "suspend", label: "Suspender", tone: "outline" },
  ],
  trial_expired: [
    { action: "mark-paid", label: "Activar (primer pago)" },
    { action: "extend-trial", label: "Extender la prueba", tone: "outline" },
  ],
  active: [{ action: "mark-past-due", label: "Marcar morosa", tone: "outline" }],
  past_due: [
    { action: "mark-paid", label: "Registrar pago" },
    { action: "suspend", label: "Suspender", tone: "danger" },
  ],
  suspended: [{ action: "reactivate", label: "Reactivar" }],
  cancelled: [],
  none: [],
};

function Subtitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <h3 className="mt-10 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-linea pt-3 text-base font-medium text-tinta">
      <span>{children}</span>
      {aside ? <span className="text-xs font-normal text-tinta-3">{aside}</span> : null}
    </h3>
  );
}

function StatusNote({ org, today }: { org: OrganizationDetail; today: string }) {
  const s = org.subscription;
  if (!s) return <p className="mt-6 border-l-2 border-linea pl-3 text-sm text-tinta-2">Sin suscripción: acceso completo y sin límites.</p>;
  const since = s.status_changed_at ? formatLongDate(s.status_changed_at.slice(0, 10)) : null;
  const reason = s.status_reason ? ` ${s.status_reason.replace(/\.?$/, ".")}` : "";
  const note = "mt-6 border-l-2 pl-3 text-sm text-tinta-2";
  switch (s.effective_status) {
    case "trial": {
      const left = s.trial_ends_at ? daysBetween(today, s.trial_ends_at) : null;
      return (
        <p className={cn(note, "border-acento-vivo")}>
          En prueba hasta el {s.trial_ends_at ? formatLongDate(s.trial_ends_at) : "—"}
          {left != null ? ` (${left === 0 ? "vence hoy" : plural(left, "queda un día", `quedan ${left} días`)})` : ""}. Si vence sin
          activarse, queda en solo lectura.
        </p>
      );
    }
    case "trial_expired":
      return (
        <p className={cn(note, "border-ladrillo")}>
          La prueba venció el {s.trial_ends_at ? formatLongDate(s.trial_ends_at) : "—"}. La corredora está en{" "}
          <strong className="font-medium text-tinta">solo lectura</strong> hasta que se active o se cancele.
        </p>
      );
    case "active":
      return (
        <p className={cn(note, "border-acento-vivo")}>
          Al día{s.next_billing_date ? "." : ", sin fecha de próximo cobro."}
          {s.next_billing_date ? (
            <>
              {" "}
              Próximo cobro el {formatLongDate(s.next_billing_date)} por <span className="cifra">{formatUf(s.plan.price_uf)}</span>.
            </>
          ) : null}
        </p>
      );
    case "past_due":
      return (
        <p className={cn(note, "border-ladrillo")}>
          Morosa{since ? ` desde el ${since}` : ""}.{reason} Mantiene el acceso completo, con un aviso al titular y a los administradores.
        </p>
      );
    case "suspended":
      return (
        <p className={cn(note, "border-ladrillo")}>
          Suspendida{since ? ` desde el ${since}` : ""}: <strong className="font-medium text-tinta">solo lectura</strong>.{reason}
        </p>
      );
    default:
      return (
        <p className={cn(note, "border-linea")}>
          Cancelada{since ? ` el ${since}` : ""}.{reason} Sus usuarios no pueden ingresar.
          {org.purged_at ? ` Sus datos se suprimieron el ${formatLongDate(org.purged_at.slice(0, 10))}: quedan los contratos y las cuotas.` : ""}
        </p>
      );
  }
}

/**
 * Ficha de una corredora en la consola (?corredora=ID): suscripción, uso contra límites, identidad legal,
 * equipo y bitácora, con las acciones del rol. Cada acción pide motivo y queda en la auditoría.
 */
export function OrganizationSheet({
  id,
  onClose,
  canWrite,
  today,
}: {
  id: number | null;
  onClose: () => void;
  canWrite: boolean;
  today: string;
}) {
  const org = useOrganization(id);
  const users = useOrganizationUsers(id);
  const log = useAudit({ organization: id ? String(id) : "", action: "", actor: "", from: "", to: "", page: 1 });
  const plans = usePlans();
  const actions = useOrganizationActions();
  const toast = useToast();
  const [current, setCurrent] = useState<SheetAction | null>(null);
  const [link, setLink] = useState<{ link: OneTimeLink; member: TeamMember } | null>(null);

  const data = org.data;
  const members = useMemo(
    () => [...(users.data ?? [])].sort((a, b) => (a.role === "MASTER" ? -1 : b.role === "MASTER" ? 1 : 0)),
    [users.data],
  );

  if (id == null) return null;
  if (!data) {
    return (
      <SidePanel open onClose={onClose} label="Ficha de la corredora" title="Corredora" width="wide">
        {org.isError ? (
          <Alert severity="error" className="mt-6">
            No se pudo cargar la corredora.
          </Alert>
        ) : (
          <LoadingBlock />
        )}
      </SidePanel>
    );
  }

  const status = (data.subscription?.effective_status ?? "none") as EffectiveStatus;
  const cancelled = status === "cancelled";
  const natural = data.kind === "natural";
  const writable = canWrite && !cancelled;
  const transferable = members.filter((m) => m.role !== "MASTER" && m.is_active && m.activated);
  const done = (message: string) => {
    toast.show(message);
    setCurrent(null);
  };

  // ── Acciones (panel de confirmación con motivo) ──
  if (current?.kind === "edit") {
    return <EditOrganizationPanel organization={data} onClose={() => setCurrent(null)} onSaved={() => done("Datos de la corredora guardados.")} />;
  }
  if (link) {
    return (
      <SidePanel
        open
        onClose={() => setLink(null)}
        label="Enlace de restablecimiento"
        title={link.member.full_name || link.member.email}
        subtitle={data.display_name}
        footer={<Button onClick={() => setLink(null)}>Volver a la ficha</Button>}
      >
        <div className="mt-6">
          <OneTimeLinkView link={link.link} />
        </div>
      </SidePanel>
    );
  }
  if (current) {
    const back = () => setCurrent(null);
    const sub = (action: SubscriptionAction, extra: (v: Record<string, string>) => Record<string, unknown> = () => ({})) => async (
      v: Record<string, string>,
    ) => actions.subscription.mutateAsync({ id: data.id, action, reason: v.reason, confirmation: v.confirmation, ...extra(v) });
    const samePlans = (plans.data ?? []).filter((p) => p.organization_kind === data.kind && p.id !== data.subscription?.plan.id);
    const planOptions = (kind: "natural" | "legal", list = plans.data ?? []) =>
      list
        .filter((p) => p.organization_kind === kind && p.is_offered)
        .map((p) => ({ value: String(p.id), label: `${p.name} · ${formatUf(p.price_uf)} al mes` }));
    const common = { onClose: back };

    if (current.kind === "subscription") {
      const s = data.subscription;
      switch (current.action) {
        case "mark-paid": {
          const from = s?.next_billing_date && s.next_billing_date > today ? s.next_billing_date : today;
          return (
            <ActionPanel {...common}
              title={status === "past_due" ? "Registrar pago" : "Activar la suscripción"}
              description={<p>Se registra el pago del plan {s?.plan.name} (<span className="cifra">{formatUf(s?.plan.price_uf ?? 0)}</span>) y la corredora queda al día.</p>}
              fields={[{ name: "next_billing_date", label: "Próximo cobro", type: "date", defaultValue: addMonths(from, 1) }]}
              confirmLabel="Registrar pago"
              onSubmit={async (v) => {
                await sub("mark-paid", (x) => ({ next_billing_date: x.next_billing_date || null }))(v);
                done(`${data.display_name} quedó al día.`);
              }}
            />
          );
        }
        case "mark-past-due":
          return (
            <ActionPanel {...common} title="Marcar como morosa" confirmLabel="Marcar morosa"
              description={<p>La corredora mantiene el acceso completo. El titular y los administradores verán un aviso de pago pendiente.</p>}
              onSubmit={async (v) => {
                await sub("mark-past-due")(v);
                done(`${data.display_name} quedó morosa.`);
              }}
            />
          );
        case "suspend":
          return (
            <ActionPanel {...common} danger title="Suspender la suscripción" confirmLabel="Suspender"
              description={<p>La corredora queda en <strong className="font-medium text-tinta">solo lectura</strong>: ve su cartera pero no puede crear ni editar. No se borra nada.</p>}
              onSubmit={async (v) => {
                await sub("suspend")(v);
                done(`${data.display_name} quedó suspendida.`);
              }}
            />
          );
        case "reactivate":
          return (
            <ActionPanel {...common} title="Reactivar la suscripción" confirmLabel="Reactivar"
              description={<p>La corredora vuelve a estar al día, con acceso completo.</p>}
              onSubmit={async (v) => {
                await sub("reactivate")(v);
                done(`${data.display_name} quedó al día.`);
              }}
            />
          );
        case "extend-trial": {
          const base = s?.trial_ends_at && s.trial_ends_at > today ? s.trial_ends_at : today;
          return (
            <ActionPanel {...common} title="Extender la prueba" confirmLabel="Extender"
              description={<p>La prueba sigue hasta la fecha que elijas{status === "trial_expired" ? " y la corredora vuelve a tener acceso completo" : ""}.</p>}
              fields={[{ name: "until", label: "Prueba hasta", type: "date", required: true, defaultValue: addDays(base, 15) }]}
              onSubmit={async (v) => {
                await sub("extend-trial", (x) => ({ until: x.until }))(v);
                done(`La prueba de ${data.display_name} sigue hasta el ${formatMediumDate(v.until)}.`);
              }}
            />
          );
        }
        case "change-plan":
          return (
            <ActionPanel {...common} title="Cambiar el plan" confirmLabel="Cambiar el plan"
              description={
                <p>
                  Hoy tiene {s?.plan.name}. Si el plan nuevo tiene límites más bajos que el uso, no se borra nada: la corredora no
                  podrá crear más hasta quedar bajo el límite.
                </p>
              }
              fields={[{ name: "plan", label: "Plan nuevo", type: "select", required: true,
                options: planOptions(data.kind, samePlans) }]}
              onSubmit={async (v) => {
                await sub("change-plan", (x) => ({ plan: Number(x.plan) }))(v);
                done(`${data.display_name} cambió de plan.`);
              }}
            />
          );
        case "cancel":
          return (
            <ActionPanel {...common} danger title="Cancelar la suscripción" confirmLabel="Cancelar la suscripción" confirmName={data.display_name}
              description={
                <p>
                  Sus usuarios dejan de poder ingresar. Los datos se conservan según la política de retención. Una suscripción
                  cancelada no se reactiva desde la consola.
                </p>
              }
              onSubmit={async (v) => {
                await sub("cancel")(v);
                done(`La suscripción de ${data.display_name} quedó cancelada.`);
              }}
            />
          );
      }
    }

    if (current.kind === "limits") {
      const plan = data.limits.plan;
      const fields: ActionField[] = [
        { name: "max_properties", label: "Propiedades", plan: plan?.max_properties, value: data.limits.adjusted.max_properties },
        ...(natural ? [] : [{ name: "max_users", label: "Usuarios", plan: plan?.max_users, value: data.limits.adjusted.max_users }]),
        { name: "max_storage_mb", label: "Almacenamiento (MB)", plan: plan?.max_storage_mb, value: data.limits.adjusted.max_storage_mb },
      ].map((f) => ({
        name: f.name,
        label: f.label,
        type: "number" as const,
        defaultValue: f.value == null ? "" : String(f.value),
        help: `Vacío: lo del plan (${f.plan == null ? "sin límite" : f.plan.toLocaleString("es-CL")}).`,
      }));
      return (
        <ActionPanel {...common} title="Ajustar límites" confirmLabel="Guardar límites" fields={fields}
          description={<p>Un ajuste de Nua por sobre el plan de esta corredora. Bajarlo por debajo del uso no borra nada: solo impide crear más.</p>}
          onSubmit={async (v) => {
            const number = (x: string | undefined) => (x == null || x.trim() === "" ? null : Number(x));
            const result = await actions.limits.mutateAsync({
              id: data.id,
              reason: v.reason,
              max_properties: number(v.max_properties),
              ...(natural ? {} : { max_users: number(v.max_users) }),
              max_storage_mb: number(v.max_storage_mb),
            });
            toast.show(result.warnings?.length ? result.warnings.join(" ") : "Límites guardados.", {
              tone: result.warnings?.length ? "signal" : undefined,
            });
            setCurrent(null);
          }}
        />
      );
    }

    if (current.kind === "convert") {
      return (
        <ActionPanel {...common} title="Pasar a persona jurídica" confirmLabel="Pasar a jurídica"
          description={
            <p>
              La corredora conserva su cartera, su titular y su historial; cambian su identidad legal y el plan, que debe ser
              uno de persona jurídica. Después podrá tener equipo.
            </p>
          }
          fields={[
            { name: "rut", label: "RUT de la empresa", required: true, placeholder: "76.543.210-3" },
            { name: "legal_name", label: "Razón social", required: true },
            { name: "display_name", label: "Nombre de fantasía", defaultValue: data.display_name },
            { name: "business_activity", label: "Giro", required: true },
            { name: "legal_representative_name", label: "Representante legal", required: true },
            { name: "legal_representative_rut", label: "RUT del representante", required: true, defaultValue: data.rut.includes("•") ? "" : data.rut },
            { name: "plan", label: "Plan", type: "select", required: true, options: planOptions("legal") },
          ]}
          onSubmit={async ({ plan, ...v }) => {
            await actions.convert.mutateAsync({ id: data.id, ...v, plan: Number(plan) });
            done(`${data.display_name} pasó a persona jurídica.`);
          }}
        />
      );
    }

    if (current.kind === "transfer") {
      return (
        <ActionPanel {...common} needsVerification title="Transferir la titularidad" confirmLabel="Transferir"
          description={
            <p>
              El titular actual{data.titular ? ` (${data.titular.full_name || data.titular.email})` : ""} pasa a Administrador. Hazlo solo
              si la corredora lo pidió y no puede hacerlo desde Configuración, después de verificar la identidad de quien lo pide.
            </p>
          }
          fields={[
            { name: "new_titular", label: "Nuevo titular", type: "select", required: true,
              options: transferable.map((m) => ({ value: String(m.id), label: `${m.full_name || m.email} · ${AGENCY_ROLE[m.role]}` })) },
          ]}
          onSubmit={async (v) => {
            await actions.transfer.mutateAsync({ id: data.id, new_titular: Number(v.new_titular), reason: v.reason, verification: v.verification });
            done("Titularidad transferida.");
          }}
        />
      );
    }

    if (current.kind === "member") {
      const m = current.member;
      const who = m.full_name || m.email;
      const config = {
        "reset-link": {
          title: "Enlace de restablecimiento",
          confirm: "Emitir el enlace",
          text: `Un enlace de un solo uso para que ${who} cree una contraseña nueva. Se muestra una vez y se envía solo a ${m.email}.`,
          verification: true,
        },
        deactivate: {
          title: "Desactivar la cuenta",
          confirm: "Desactivar",
          text: `${who} no podrá ingresar. Sus propiedades a cargo y su historial no cambian.`,
          verification: false,
        },
        activate: { title: "Activar la cuenta", confirm: "Activar", text: `${who} vuelve a poder ingresar.`, verification: false },
      }[current.operation];
      return (
        <ActionPanel {...common} title={config.title} confirmLabel={config.confirm} danger={current.operation === "deactivate"}
          needsVerification={config.verification} description={<p>{config.text}</p>}
          onSubmit={async (v) => {
            const result = await actions.userOperation.mutateAsync({
              id: data.id, userId: m.id, operation: current.operation, reason: v.reason, verification: v.verification,
            });
            if (current.operation === "reset-link") {
              setCurrent(null);
              setLink({ link: result as OneTimeLink, member: m });
            } else done(current.operation === "deactivate" ? `La cuenta de ${who} quedó desactivada.` : `La cuenta de ${who} quedó activa.`);
          }}
        />
      );
    }
  }

  // ── Ficha ──
  const s = data.subscription;
  const usage = data.usage;
  const adjusted = Object.values(data.limits.adjusted).some((v) => v != null);
  const actionLink = (label: string, onClick: () => void, danger = false) => (
    <li>
      <button type="button" onClick={onClick} className={cn("tactil text-left underline decoration-linea underline-offset-4 hover:decoration-current", danger ? "text-ladrillo" : "text-tinta")}>
        {label}
      </button>
    </li>
  );
  const statusLabel = <span className={STATUS_CLASS[STATUS[status].tone]}>{STATUS[status].label}</span>;

  return (
    <SidePanel
      open
      onClose={onClose}
      width="wide"
      label="Ficha de la corredora"
      title={data.display_name}
      subtitle={
        <>
          {KIND[data.kind]} · RUT <span className="cifra">{data.rut}</span> · {statusLabel}
        </>
      }
      footer={
        writable && PRIMARY[status].length ? (
          <>
            {PRIMARY[status].map((p) => (
              <Button key={p.action} variant={p.tone === "outline" ? "outline" : "solid"} color={p.tone === "danger" ? "danger" : p.tone === "outline" ? "neutral" : "primary"}
                onClick={() => setCurrent({ kind: "subscription", action: p.action })}>
                {p.label}
              </Button>
            ))}
            <button type="button" className="tactil ml-auto text-sm text-tinta-2 underline-offset-4 hover:underline" onClick={onClose}>
              Cerrar
            </button>
          </>
        ) : (
          <>
            <Button variant="outline" color="neutral" onClick={onClose}>
              Cerrar
            </Button>
            {!canWrite ? <p className="text-xs text-tinta-3">Tu rol es de solo lectura.</p> : null}
          </>
        )
      }
    >
      <StatusNote org={data} today={today} />

      <Subtitle>Suscripción</Subtitle>
      {s ? (
        <Leaders className="mt-4 text-sm">
          <LeaderRow label="Plan">
            {s.plan.name} <span className="text-tinta-3">· <span className="cifra">{formatUf(s.plan.price_uf)}</span> al mes</span>
          </LeaderRow>
          <LeaderRow label="Estado">{statusLabel}</LeaderRow>
          <LeaderRow label="Alta">{formatMediumDate(data.created_at.slice(0, 10))}</LeaderRow>
          {s.trial_ends_at ? <LeaderRow label="Prueba hasta">{formatMediumDate(s.trial_ends_at)}</LeaderRow> : null}
          {s.next_billing_date ? <LeaderRow label="Próximo cobro">{formatMediumDate(s.next_billing_date)}</LeaderRow> : null}
          {s.status_reason ? <LeaderRow label="Último motivo">{s.status_reason}</LeaderRow> : null}
        </Leaders>
      ) : (
        <p className="mt-3 text-sm text-tinta-3">Sin suscripción.</p>
      )}

      <Subtitle aside={adjusted ? "con ajuste de la consola" : s ? `según el plan ${s.plan.name}` : undefined}>Uso y límites</Subtitle>
      {usage ? (
        <>
          <dl className="mt-4 space-y-4 text-sm">
            <div className="grid grid-cols-[9rem_1fr] gap-3">
              <dt className="text-tinta-3">Propiedades</dt>
              <dd>
                <UsageBar used={usage.active_properties} limit={data.limits.properties} label="Propiedades usadas" />
                {usage.archived_properties ? (
                  <span className="mt-1 block text-xs text-tinta-3">
                    más {plural(usage.archived_properties, "una archivada, que no cuenta", `${usage.archived_properties} archivadas, que no cuentan`)}
                  </span>
                ) : null}
              </dd>
            </div>
            <div className="grid grid-cols-[9rem_1fr] gap-3">
              <dt className="text-tinta-3">Usuarios</dt>
              <dd>
                {natural ? (
                  <>
                    <span className="cifra">1</span> <span className="text-tinta-3">· persona natural: siempre su titular</span>
                  </>
                ) : (
                  <UsageBar used={usage.users} limit={data.limits.users} label="Usuarios activos" />
                )}
              </dd>
            </div>
            <div className="grid grid-cols-[9rem_1fr] gap-3">
              <dt className="text-tinta-3">Almacenamiento</dt>
              <dd>
                <UsageBar used={usage.storage_bytes / MB} limit={data.limits.storage_mb} format={formatMb} label="Almacenamiento usado" />
              </dd>
            </div>
            <div className="grid grid-cols-[9rem_1fr] gap-3">
              <dt className="text-tinta-3">Contratos vigentes</dt>
              <dd className="cifra">{usage.current_rentals}</dd>
            </div>
            <div className="grid grid-cols-[9rem_1fr] gap-3">
              <dt className="text-tinta-3">Activos en 30 días</dt>
              <dd className="cifra">{usage.active_users_30d}</dd>
            </div>
            <div className="grid grid-cols-[9rem_1fr] gap-3">
              <dt className="text-tinta-3">Última actividad</dt>
              <dd>{when(usage.last_activity, today)}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-tinta-3">
            Conteos calculados {when(usage.computed_at, today)}. La consola no ve la cartera, solo estos totales.
          </p>
        </>
      ) : (
        <p className="mt-3 text-sm text-tinta-3">Todavía no hay conteos de uso.</p>
      )}
      {canWrite ? (
        <button
          type="button"
          className={cn(linkClasses, "tactil mt-2 text-xs")}
          disabled={actions.refreshUsage.isPending}
          onClick={() =>
            actions.refreshUsage.mutate(data.id, {
              onSuccess: () => toast.show("Uso actualizado."),
              onError: (e) => toast.show(apiErrorMessage(e, "No se pudo actualizar el uso."), { tone: "signal" }),
            })
          }
        >
          {actions.refreshUsage.isPending ? "Actualizando…" : "Actualizar el uso ahora"}
        </button>
      ) : null}

      <Subtitle aside={KIND[data.kind]}>Identidad legal</Subtitle>
      <Leaders className="mt-4 text-sm">
        {natural ? (
          <>
            <LeaderRow label="Nombres">{data.first_names}</LeaderRow>
            <LeaderRow label="Apellidos">{data.last_names}</LeaderRow>
          </>
        ) : (
          <>
            <LeaderRow label="Razón social">{data.legal_name}</LeaderRow>
            <LeaderRow label="Nombre de fantasía">{data.display_name}</LeaderRow>
          </>
        )}
        <LeaderRow label="RUT" mono>{data.rut}</LeaderRow>
        <LeaderRow label="Giro">{data.business_activity || <span className="text-tinta-3">sin inicio de actividades</span>}</LeaderRow>
        {natural ? (
          data.display_name !== `${data.first_names} ${data.last_names}`.trim() ? <LeaderRow label="Nombre de fantasía">{data.display_name}</LeaderRow> : null
        ) : (
          <LeaderRow label="Representante legal">
            {data.legal_representative_name} <span className="cifra text-tinta-3">{data.legal_representative_rut}</span>
          </LeaderRow>
        )}
        <LeaderRow label="Domicilio">
          {data.street} {data.street_number}
          {data.unit ? `, ${data.unit}` : ""}, {data.town_detail.name}
        </LeaderRow>
        {data.town_detail.region ? <LeaderRow label="Región">{data.town_detail.region}</LeaderRow> : null}
        {data.phone ? <LeaderRow label="Teléfono" mono>{data.phone}</LeaderRow> : null}
        {data.email ? <LeaderRow label="Correo">{data.email}</LeaderRow> : null}
        {data.billing_email ? <LeaderRow label="Facturación">{data.billing_email}</LeaderRow> : null}
      </Leaders>

      <Subtitle aside={natural ? "un solo usuario" : plural(members.length, "un usuario", `${members.length} usuarios`)}>Equipo</Subtitle>
      {users.isLoading ? <LoadingBlock /> : null}
      <ul className="mt-2 text-sm">
        {members.map((m) => (
          <li key={m.id} className="flex items-baseline justify-between gap-4 border-b border-linea-2 py-2.5">
            <span className="min-w-0">
              {m.full_name || m.email}
              {m.role === "MASTER" ? <span className="text-xs text-tinta-3"> · titular</span> : null}
              {!m.is_active ? (
                <span className="text-xs text-tinta-3"> · desactivada</span>
              ) : !m.activated ? (
                <span className="text-xs text-tinta-3"> · aún no activa su cuenta</span>
              ) : null}
              <span className="mt-0.5 block break-all text-xs text-tinta-3">
                {m.email} · {AGENCY_ROLE[m.role]}
              </span>
            </span>
            <span className="shrink-0 text-right text-xs text-tinta-3">
              {when(m.last_login, today)}
              {writable ? (
                <span className="mt-1 flex flex-col items-end gap-1">
                  {m.is_active ? (
                    <button type="button" className={cn(linkClasses, "tactil")} onClick={() => setCurrent({ kind: "member", operation: "reset-link", member: m })}>
                      {m.activated ? "Enlace de restablecimiento" : "Enlace de activación"}
                    </button>
                  ) : null}
                  {m.role !== "MASTER" ? (
                    <button type="button" className={cn(linkClasses, "tactil")}
                      onClick={() => setCurrent({ kind: "member", operation: m.is_active ? "deactivate" : "activate", member: m })}>
                      {m.is_active ? "Desactivar" : "Activar"}
                    </button>
                  ) : null}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {!natural ? (
        <p className="mt-3 text-xs text-tinta-3">
          Modo de acceso:{" "}
          <span className="text-tinta-2">{data.property_access === "assigned" ? "cada corredor ve solo sus propiedades" : "todos ven todas las propiedades"}</span>.
          Lo eligen el titular y los administradores.
        </p>
      ) : null}

      {writable ? (
        <>
          <Subtitle>Más acciones</Subtitle>
          <ul className="mt-3 space-y-2 text-sm">
            {actionLink("Cambiar el plan", () => setCurrent({ kind: "subscription", action: "change-plan" }))}
            {status === "trial" || status === "trial_expired"
              ? actionLink("Extender la prueba", () => setCurrent({ kind: "subscription", action: "extend-trial" }))
              : null}
            {actionLink("Ajustar límites", () => setCurrent({ kind: "limits" }))}
            {actionLink("Editar datos de la corredora", () => setCurrent({ kind: "edit" }))}
            {natural ? actionLink("Pasar a persona jurídica", () => setCurrent({ kind: "convert" })) : null}
            {!natural && transferable.length ? actionLink("Transferir la titularidad", () => setCurrent({ kind: "transfer" })) : null}
            {actionLink("Cancelar la suscripción", () => setCurrent({ kind: "subscription", action: "cancel" }), true)}
          </ul>
        </>
      ) : null}

      <Subtitle aside={<Link to={`/auditoria?corredora=${data.id}`} className={linkClasses}>Ver en la auditoría</Link>}>Bitácora</Subtitle>
      {log.data?.results.length ? (
        <ol className="mt-2 text-sm">
          {log.data.results.slice(0, 5).map((entry) => {
            const action = auditAction(entry.action);
            return (
              <li key={entry.id} className="border-b border-linea-2 py-2.5">
                <span className={action.signal ? "text-ladrillo" : undefined}>{action.label}</span>
                <span className="mt-0.5 block text-xs text-tinta-3">
                  {when(entry.created_at, today)} · {entry.actor ? entry.actor.full_name || entry.actor.email : "Nua (manage.py)"}
                  {entry.reason ? ` · «${entry.reason}»` : ""}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-3 text-sm text-tinta-3">{log.isLoading ? "Cargando…" : "Sin acciones de la consola todavía."}</p>
      )}
    </SidePanel>
  );
}
