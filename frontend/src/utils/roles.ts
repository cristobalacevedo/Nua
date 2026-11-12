import type { Role } from "../types/api";

/**
 * Roles dentro de la corredora (accounts/permissions.py, plan de la consola 4.2), de mayor a menor
 * rango, como se explican en Equipo. MASTER es el Titular y SUPERUSER, el Supervisor.
 */
export const ROLES: { id: Role; label: string; rank: number; description: string }[] = [
  {
    id: "MASTER",
    label: "Titular",
    rank: 4,
    description: "Responde por la corredora ante Nua. Hay uno solo, y transfiere la titularidad desde su cuenta.",
  },
  {
    id: "ADMIN",
    label: "Administrador",
    rank: 3,
    description: "Datos de la corredora, modo de acceso, catálogos propios y usuarios de rango menor. No toca al titular.",
  },
  {
    id: "SUPERUSER",
    label: "Supervisor",
    rank: 2,
    description: "Ve y trabaja toda la cartera y reasigna propiedades. No administra usuarios.",
  },
  {
    id: "USER",
    label: "Corredor",
    rank: 1,
    description: "Trabaja todas las propiedades o solo las suyas, según el modo de acceso de la corredora.",
  },
  { id: "GUEST", label: "Invitado", rank: 0, description: "Solo lectura de toda la cartera. Pensado para un contador." },
];

export const roleRank = (role: Role | string): number => ROLES.find((r) => r.id === role)?.rank ?? 0;

export const roleLabel = (role: Role | string): string => ROLES.find((r) => r.id === role)?.label ?? String(role);

type Account = { role: Role | string; is_superuser?: boolean };

/** El superusuario de Django tiene el alcance de Titular dentro de su corredora (role_rank del backend). */
export const accountRank = (account: Account): number => (account.is_superuser ? 4 : roleRank(account.role));

/** Rol para mostrar: "Administrador", "Corredor"… y, si es el superusuario de Django, "(superusuario)". */
export const accountRoleLabel = (account: Account): string =>
  account.is_superuser ? `${roleLabel(account.role)} (superusuario)` : roleLabel(account.role);
