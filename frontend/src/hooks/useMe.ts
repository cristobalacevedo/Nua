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
 * Si la persona puede crear y editar en la cartera (permissions.write_portfolio del backend): el
 * Invitado solo lee. Mientras carga el perfil se asume que sí; la API igual responde 403.
 */
export function useCanWrite(): { canWrite: boolean; reason: string | null } {
  const { data } = useMe();
  const canWrite = data?.permissions?.write_portfolio !== false;
  return { canWrite, reason: canWrite ? null : READ_ONLY_REASON };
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
