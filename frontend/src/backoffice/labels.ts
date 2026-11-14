/** Textos de la consola (anexos/mockup/consola/base.js y datos.js): estados, tipos, roles y acciones. */
import type { OrganizationKind } from "../types/api";
import type { AttentionItem, EffectiveStatus, PlatformRole } from "./types";

export const STATUS: Record<EffectiveStatus, { label: string; tone: "tinta" | "tinta-2" | "tinta-3" | "ladrillo" }> = {
  trial: { label: "En prueba", tone: "tinta" },
  trial_expired: { label: "Prueba vencida", tone: "ladrillo" },
  active: { label: "Al día", tone: "tinta-2" },
  past_due: { label: "Morosa", tone: "ladrillo" },
  suspended: { label: "Suspendida", tone: "ladrillo" },
  cancelled: { label: "Cancelada", tone: "tinta-3" },
  none: { label: "Sin suscripción", tone: "tinta-3" },
};

export const STATUS_CLASS = { tinta: "text-tinta", "tinta-2": "text-tinta-2", "tinta-3": "text-tinta-3", ladrillo: "text-ladrillo" };

export const KIND: Record<OrganizationKind, string> = { natural: "Persona natural", legal: "Persona jurídica" };

export const STAFF_ROLE: Record<PlatformRole, { label: string; description: string }> = {
  OWNER: { label: "Owner", description: "Todo: corredoras, suscripciones, límites, planes y staff." },
  OPERATOR: {
    label: "Operador",
    description: "Corredoras, suscripciones, límites, paso a jurídica, titularidad y cuentas. No toca planes ni staff.",
  },
  VIEWER: { label: "Lectura", description: "Solo lectura, con el RUT de las personas naturales enmascarado." },
};

export const AGENCY_ROLE: Record<string, string> = {
  MASTER: "Titular",
  ADMIN: "Administrador",
  SUPERUSER: "Supervisor",
  USER: "Corredor",
  GUEST: "Invitado",
};

/** Acciones de la auditoría: texto, grupo y si es una señal (en ladrillo). */
export const AUDIT_ACTIONS: Record<string, { label: string; group: string; signal?: boolean }> = {
  "auth.login": { label: "Ingresó a la consola", group: "Ingresos" },
  "auth.login_failed": { label: "Ingreso fallido", group: "Ingresos", signal: true },
  "auth.mfa_failed": { label: "Código de verificación incorrecto", group: "Ingresos", signal: true },
  "auth.mfa_enroll": { label: "Activó la verificación en dos pasos", group: "Ingresos" },
  "auth.recovery_code_used": { label: "Usó un código de recuperación", group: "Ingresos", signal: true },
  "auth.recovery_codes": { label: "Generó códigos de recuperación nuevos", group: "Ingresos" },
  "auth.logout": { label: "Cerró la sesión", group: "Ingresos" },
  "organization.create": { label: "Dio de alta la corredora", group: "Corredoras" },
  "organization.update": { label: "Editó los datos de la corredora", group: "Corredoras" },
  "organization.limits": { label: "Ajustó los límites", group: "Corredoras" },
  "organization.convert": { label: "Pasó a persona jurídica", group: "Corredoras" },
  "organization.transfer_ownership": { label: "Transfirió la titularidad", group: "Corredoras" },
  "organization.refresh_usage": { label: "Actualizó el uso", group: "Corredoras" },
  "organization.purge": { label: "Suprimió los datos tras cancelar", group: "Corredoras", signal: true },
  "subscription.change_plan": { label: "Cambió el plan", group: "Suscripciones" },
  "subscription.change_plan_down": { label: "Bajó de plan", group: "Suscripciones", signal: true },
  "subscription.extend_trial": { label: "Extendió la prueba", group: "Suscripciones" },
  "subscription.mark_past_due": { label: "Marcó como morosa", group: "Suscripciones" },
  "subscription.mark_paid": { label: "Registró el pago", group: "Suscripciones" },
  "subscription.suspend": { label: "Suspendió la suscripción", group: "Suscripciones", signal: true },
  "subscription.reactivate": { label: "Reactivó la suscripción", group: "Suscripciones" },
  "subscription.cancel": { label: "Canceló la suscripción", group: "Suscripciones", signal: true },
  "user.reset_link": { label: "Emitió un enlace de restablecimiento", group: "Cuentas" },
  "user.deactivate": { label: "Desactivó una cuenta", group: "Cuentas", signal: true },
  "user.activate": { label: "Activó una cuenta", group: "Cuentas" },
  "plan.create": { label: "Creó un plan", group: "Planes" },
  "plan.update": { label: "Editó un plan", group: "Planes" },
  "staff.create": { label: "Agregó a una persona al staff", group: "Staff" },
  "staff.update": { label: "Editó una cuenta del staff", group: "Staff" },
  "staff.reset_mfa": { label: "Restableció la verificación de alguien del staff", group: "Staff" },
  "staff.change_password": { label: "Cambió su contraseña", group: "Staff" },
};

export const auditAction = (action: string) => AUDIT_ACTIONS[action] ?? { label: action, group: "Otras" };

/** "Requieren atención" del Resumen: qué pasa, en una línea. */
export function attentionText(item: AttentionItem): { what: string; signal: boolean } {
  switch (item.kind) {
    case "trial_ending":
      return { what: "La prueba vence pronto", signal: false };
    case "trial_expired":
      return { what: "Prueba vencida: está en solo lectura", signal: true };
    case "past_due":
      return { what: "Morosa", signal: true };
    case "suspended":
      return { what: "Suspendida: solo lectura", signal: true };
    case "property_limit":
      return { what: item.full ? "Llegó al límite de propiedades" : "Cerca del límite de propiedades", signal: false };
    case "user_limit":
      return { what: "Usa todos sus usuarios", signal: false };
    case "inactive":
      return { what: "Sin actividad en 30 días", signal: false };
  }
}

/** "1,4 UF" (el precio llega como texto decimal). */
export const formatUf = (value: string | number) =>
  `${Number(value).toLocaleString("es-CL", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} UF`;
