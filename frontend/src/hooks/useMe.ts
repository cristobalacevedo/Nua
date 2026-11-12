import { DEFAULT_TIMEZONE, toLocalISODate } from "../utils/dates";
import { useQuery } from "@tanstack/react-query";
import { api } from "../utils/api";
import type { Profile, Role } from "../types/api";

/** Perfil de la persona conectada (GET api/users/me/). */
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => (await api.get<Profile>("api/users/me/")).data,
    staleTime: 5 * 60_000,
  });
}

export const ROLE_LABEL: Record<Role, string> = {
  MASTER: "Titular",
  ADMIN: "Administrador",
  SUPERUSER: "Supervisor",
  USER: "Corredor",
  GUEST: "Invitado",
};

export const READ_ONLY_REASON = "Tu rol es Invitado: solo puedes consultar.";

/**
 * Si la persona puede crear y editar en la cartera (permissions.write_portfolio del backend) y, si no,
 * por qué: la cuenta de la corredora está en solo lectura (suspendida o con la prueba vencida) o su
 * rol es Invitado. Mientras carga el perfil se asume que sí; la API igual responde 403.
 */
export function useCanWrite(): { canWrite: boolean; reason: string | null } {
  const { data } = useMe();
  return writeAccess(data);
}

export function writeAccess(profile?: Profile | null): { canWrite: boolean; reason: string | null } {
  if (!profile) return { canWrite: true, reason: null };
  const organization = profile.organization;
  if (organization?.access === "read_only")
    return { canWrite: false, reason: organization.read_only_reason ?? "La cuenta de la corredora está en solo lectura." };
  const canWrite = profile.permissions?.write_portfolio !== false;
  return { canWrite, reason: canWrite ? null : READ_ONLY_REASON };
}

/** Si el plan de la corredora incluye la estimación de riesgo (sin perfil todavía, se asume que sí). */
export function useHasRisk(): boolean {
  const { data } = useMe();
  return data?.organization?.features?.risk !== false;
}

/** Nombre para mostrar: nombre y apellido si existen; si no, el usuario. */
export const displayName = (profile?: Pick<Profile, "first_name" | "last_name" | "username"> | null, fallback = "Cuenta") => {
  const full = [profile?.first_name, profile?.last_name].filter(Boolean).join(" ").trim();
  return full || profile?.username || fallback;
};

/** "Hoy" (ISO) en la zona horaria del usuario; mientras carga el perfil, la de Chile. */
export function useToday(): string {
  const { data } = useMe();
  return toLocalISODate(new Date(), data?.timezone || DEFAULT_TIMEZONE);
}
