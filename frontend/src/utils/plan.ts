/**
 * Plan, suscripción y uso de la corredora (plan de la consola, 4.6), para "Plan y uso", los avisos y
 * los mensajes de límite. Las reglas viven en el backend (me.organization): aquí solo se presentan.
 */
import type { SubscriptionStatus } from "../types/api";

/** Estado de la suscripción para leer, y si va en ladrillo (señal). */
export const SUBSCRIPTION_STATUS: Record<SubscriptionStatus, { label: string; signal: boolean }> = {
  active: { label: "Al día", signal: false },
  trial: { label: "En prueba", signal: false },
  trial_expired: { label: "Prueba terminada · solo lectura", signal: true },
  past_due: { label: "Pago pendiente", signal: true },
  suspended: { label: "Suspendida · solo lectura", signal: true },
  cancelled: { label: "Cancelada", signal: true },
};

export type UsageLevel = "unlimited" | "ok" | "near" | "full";

/** Uso contra un límite: sin límite, holgado, cerca (90 % o más) o al límite. */
export function usageLevel(used: number, limit: number | null): UsageLevel {
  if (limit == null) return "unlimited";
  if (used >= limit) return "full";
  return limit > 0 && used / limit >= 0.9 ? "near" : "ok";
}

/** Porcentaje usado (0 a 100), para la barra; 0 sin límite. */
export function usagePercent(used: number, limit: number | null): number {
  if (limit == null || limit <= 0) return limit === 0 ? 100 : 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

const decimal = (n: number) => n.toFixed(1).replace(/\.0$/, "").replace(".", ",");

/** "850 MB", "1,9 GB", "10 GB" (megabytes). */
export function formatMegabytes(mb: number): string {
  if (mb >= 1024) return `${decimal(mb / 1024)} GB`;
  return mb >= 10 ? `${Math.round(mb)} MB` : `${decimal(mb)} MB`;
}

export const bytesToMegabytes = (bytes: number): number => bytes / (1024 * 1024);

/** "0,8 UF" (el precio llega como texto decimal del backend). */
export function formatPlanPrice(price: string): string {
  const value = Number(price);
  return `${value.toLocaleString("es-CL", { minimumFractionDigits: value % 1 ? 1 : 0, maximumFractionDigits: 2 })} UF`;
}
