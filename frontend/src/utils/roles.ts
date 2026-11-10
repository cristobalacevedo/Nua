import type { Role } from "../types/api";

/** Roles de accounts/permissions.py (ROLE_RANK), de mayor a menor rango, como se explican en Equipo. */
export const ROLES: { id: Role; label: string; rank: number; description: string }[] = [
  { id: "MASTER", label: "Master", rank: 4, description: "Control total: administra a todo el equipo y asigna cualquier rol." },
  { id: "ADMIN", label: "Admin", rank: 3, description: "Administra a usuarios de rango menor y los catálogos." },
  { id: "SUPERUSER", label: "Superuser", rank: 2, description: "Gestiona solo su propia cuenta." },
  { id: "USER", label: "Usuario", rank: 1, description: "Gestiona solo su propia cuenta." },
  { id: "GUEST", label: "Invitado", rank: 0, description: "Gestiona solo su propia cuenta. Es el rango más bajo." },
];

export const roleRank = (role: Role | string): number => ROLES.find((r) => r.id === role)?.rank ?? 0;

type Account = { role: Role | string; is_superuser?: boolean };

/** El superusuario de Django tiene el alcance de Master sea cual sea su rol (role_rank del backend). */
export const accountRank = (account: Account): number => (account.is_superuser ? 4 : roleRank(account.role));

/** Rol para mostrar: "Admin", "Usuario"… o "Master (superusuario)" para el superusuario de Django. */
export const accountRoleLabel = (account: Account): string =>
  account.is_superuser ? "Master (superusuario)" : (ROLES.find((r) => r.id === account.role)?.label ?? String(account.role));
