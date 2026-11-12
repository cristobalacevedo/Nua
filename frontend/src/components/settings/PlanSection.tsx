import React from "react";
import { LeaderRow, Leaders, SectionHeader, cn } from "../ui";
import { formatMediumDate } from "../../utils/dates";
import {
  SUBSCRIPTION_STATUS,
  bytesToMegabytes,
  formatMegabytes,
  formatPlanPrice,
  usageLevel,
  usagePercent,
} from "../../utils/plan";
import { countWords } from "../../utils/text";
import type { Profile } from "../../types/api";

/** Uso contra el límite: "24 de 25 · cerca", con una barra (en ladrillo al llegar al límite). */
function UsageBar({
  used,
  limit,
  format = (n: number) => n.toLocaleString("es-CL"),
  label,
}: {
  used: number;
  limit: number | null;
  format?: (n: number) => string;
  label: string;
}) {
  const level = usageLevel(used, limit);
  if (level === "unlimited")
    return (
      <span>
        <span className="cifra">{format(used)}</span> <span className="text-tinta-3">· sin límite</span>
      </span>
    );
  const percent = usagePercent(used, limit);
  return (
    <span className="block">
      <span className="block whitespace-nowrap">
        <span className={cn("cifra", level === "full" && "text-ladrillo")}>{format(used)}</span>{" "}
        <span className="text-tinta-3">
          de <span className="cifra">{format(limit!)}</span>
        </span>
        {level === "full" ? <span className="text-ladrillo"> · al límite</span> : null}
        {level === "near" ? <span className="text-tinta-2"> · cerca</span> : null}
      </span>
      <span
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-1.5 block h-[3px] w-full max-w-[9rem] bg-linea"
      >
        <span className={cn("block h-full", level === "full" ? "bg-ladrillo" : "bg-acento-vivo")} style={{ width: `${percent}%` }} />
      </span>
    </span>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-3">
      <dt className="text-tinta-3">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * Configuración > Plan y uso (anexos/mockup/consola/app-configuracion.html#plan), para el titular y los
 * administradores: plan, estado de la suscripción y uso contra los límites. Cambiar de plan o ampliar
 * un límite se pide a Nua.
 */
export function PlanSection({ me }: { me: Profile }) {
  const organization = me.organization;
  const subscription = organization?.subscription;
  if (!organization) return null;
  const { limits, usage } = organization;
  const status = subscription ? SUBSCRIPTION_STATUS[subscription.status] : null;

  return (
    <section aria-labelledby="t-plan">
      <SectionHeader id="t-plan" title="Plan y uso" />
      {subscription && status ? (
        <Leaders className="mt-6 max-w-2xl">
          <LeaderRow label="Plan">
            {subscription.plan.name}
            {subscription.plan.price_uf != null ? (
              <span className="text-tinta-3">
                {" "}
                · <span className="cifra">{formatPlanPrice(subscription.plan.price_uf)}</span> al mes
              </span>
            ) : null}
          </LeaderRow>
          <LeaderRow label="Estado">
            <span className={status.signal ? "text-ladrillo" : undefined}>{status.label}</span>
          </LeaderRow>
          {subscription.status === "active" && subscription.next_billing_date ? (
            <LeaderRow label="Próximo cobro">{formatMediumDate(subscription.next_billing_date)}</LeaderRow>
          ) : null}
          {subscription.status === "trial" && subscription.trial_ends_at ? (
            <LeaderRow label="Prueba hasta">{formatMediumDate(subscription.trial_ends_at)}</LeaderRow>
          ) : null}
          <LeaderRow label="Riesgo">
            {subscription.plan.includes_risk ? "incluido" : <span className="text-tinta-3">no incluido en tu plan</span>}
          </LeaderRow>
          <LeaderRow label="Cliente desde">{formatMediumDate(organization.customer_since)}</LeaderRow>
        </Leaders>
      ) : (
        <p className="mt-6 max-w-2xl text-sm text-tinta-2">Tu cuenta no tiene un plan asignado: no tiene límites.</p>
      )}

      <h3 className="mt-12 text-lg font-medium text-tinta">Uso</h3>
      <dl className="mt-4 max-w-2xl space-y-4 text-sm">
        <Row label="Propiedades">
          <UsageBar used={usage.properties} limit={limits.properties} label="Propiedades usadas del plan" />
          {usage.archived_properties > 0 ? (
            <span className="mt-1 block text-xs text-tinta-3">
              más {countWords(usage.archived_properties, "archivada", "archivadas", { feminine: true })}, que no cuentan
            </span>
          ) : null}
        </Row>
        <Row label="Usuarios">
          {organization.kind === "natural" ? (
            <span>
              <span className="cifra">1</span> <span className="text-tinta-3">· persona natural: solo tú</span>
            </span>
          ) : (
            <UsageBar used={usage.users} limit={limits.users} label="Usuarios usados del plan" />
          )}
        </Row>
        <Row label="Almacenamiento">
          <UsageBar
            used={bytesToMegabytes(usage.storage_bytes)}
            limit={limits.storage_mb}
            format={formatMegabytes}
            label="Almacenamiento usado del plan"
          />
          <span className="mt-1 block text-xs text-tinta-3">fotos de propiedades, boletas de gastos y logo</span>
        </Row>
      </dl>
      <p className="mt-6 max-w-2xl text-sm text-tinta-2">
        Para cambiar de plan o ampliar un límite, escribe a Nua. Las propiedades archivadas no cuentan para el límite.
      </p>
    </section>
  );
}
