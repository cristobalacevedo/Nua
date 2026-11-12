import React from "react";
import { Link } from "react-router-dom";
import { linkClasses } from "../ui";
import { useMe } from "../../hooks/useMe";
import { formatDayMonth } from "../../utils/dates";
import type { Profile } from "../../types/api";

/** "en 3 días", "mañana", "hoy". */
const trialDeadline = (days: number | null): string =>
  days == null ? "" : days <= 0 ? "hoy" : days === 1 ? "mañana" : `en ${days} días`;

interface Notice {
  label: string;
  signal: boolean;
  text: React.ReactNode;
}

/**
 * Qué dice el aviso de la suscripción para esta persona (anexos/mockup/consola/app-avisos.html):
 * - en prueba: todos; el enlace a "Plan y uso", solo titular y administradores;
 * - prueba terminada y suspendida: todos (la cuenta está en solo lectura);
 * - pago pendiente: solo titular y administradores (el resto trabaja sin aviso).
 */
export function subscriptionNotice(me: Profile): Notice | null {
  const organization = me.organization;
  const subscription = organization?.subscription;
  if (!organization || !subscription) return null;
  const titular = me.role === "MASTER";
  const admin = me.permissions.view_plan;
  const since = subscription.status_since ? formatDayMonth(subscription.status_since) : null;
  switch (subscription.status) {
    case "trial": {
      const ends = subscription.trial_ends_at;
      return {
        label: "En prueba",
        signal: false,
        text: (
          <>
            {ends
              ? `Tu prueba termina el ${formatDayMonth(ends)} (${trialDeadline(subscription.trial_days_left)}).`
              : "Tu cuenta está en prueba."}
            {admin ? (
              <>
                {" "}
                Para seguir sin interrupciones,{" "}
                <Link to="/dashboard/configuracion/plan" className={linkClasses}>
                  revisa tu plan
                </Link>
                .
              </>
            ) : null}
          </>
        ),
      };
    }
    case "trial_expired":
      return {
        label: "Prueba terminada",
        signal: true,
        text: `${subscription.trial_ends_at ? `La prueba terminó el ${formatDayMonth(subscription.trial_ends_at)}: la` : "La"} cuenta está en solo lectura: puedes consultar, pero no crear ni editar. ${
          titular ? "Escribe a Nua para activarla." : "El titular puede activarla con Nua."
        }`,
      };
    case "past_due":
      if (!admin) return null;
      return {
        label: "Pago pendiente",
        signal: true,
        text: `El pago de Nua está pendiente${since ? ` desde el ${since}` : ""}. Mantienes el acceso completo; si sigue impago, la cuenta pasará a solo lectura.`,
      };
    case "suspended":
      return {
        label: "Cuenta suspendida",
        signal: true,
        text: `${since ? `Desde el ${since} la` : "La"} cuenta de ${organization.display_name} está en solo lectura: puedes consultar tu información, pero no crear ni editar. ${
          titular ? "Escribe a Nua para reactivarla." : "El titular puede reactivarla con Nua."
        }`,
      };
    default:
      return null;
  }
}

/** Aviso de la suscripción debajo de la cabecera, en todas las páginas (plan de la consola, 4.6). */
export function SubscriptionBanner() {
  const { data: me } = useMe();
  const notice = me ? subscriptionNotice(me) : null;
  if (!notice) return null;
  return (
    <div className="border-b border-linea bg-hoja" role="status">
      <div className="mx-auto flex max-w-libro flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3 text-sm sm:px-8">
        <span className={notice.signal ? "font-medium text-ladrillo" : "font-medium text-tinta"}>{notice.label}</span>
        <span className="text-tinta-2">{notice.text}</span>
      </div>
    </div>
  );
}
