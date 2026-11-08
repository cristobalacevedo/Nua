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
  MASTER: "Master",
  ADMIN: "Admin",
  SUPERUSER: "Superuser",
  USER: "Usuario",
  GUEST: "Invitado",
};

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
