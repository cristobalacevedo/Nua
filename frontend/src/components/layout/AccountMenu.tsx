import React, { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Menu, MenuItem, cn } from "../ui";
import { useAuthStore } from "../../store/useAuthStore";
import { displayName, ROLE_LABEL, useMe } from "../../hooks/useMe";
import { useAppTheme } from "../../theme/AppThemeProvider";
import { accountRoleLabel } from "../../utils/roles";
import type { Role } from "../../types/api";

const SECTIONS = [
  { slug: "cuenta", label: "Mi cuenta" },
  { slug: "seguridad", label: "Seguridad" },
  { slug: "preferencias", label: "Preferencias" },
];

/**
 * Menú de cuenta de la cabecera: quién está conectado, accesos a Configuración y cerrar sesión.
 * Se abre con clic o con las flechas; Escape lo cierra y devuelve el foco al botón.
 */
export function AccountMenu({ active }: { active?: boolean }) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { data: me } = useMe();
  const { mode, toggleTheme } = useAppTheme();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const open = Boolean(anchor);

  const name = displayName(me ?? (user ? { username: user.username, first_name: user.firstname ?? "", last_name: user.lastname ?? "" } : null));
  const email = me?.email || user?.email || "";
  const role = (me?.role || user?.role) as Role | undefined;
  const roleLabel = me ? accountRoleLabel(me) : role ? ROLE_LABEL[role] ?? role : null;

  const openMenu = (focus?: "first" | "last") => {
    setAnchor(buttonRef.current);
    if (focus) {
      // El menú se monta en el siguiente render; luego se enfoca el primer o último ítem.
      setTimeout(() => {
        const items = document.querySelectorAll<HTMLElement>('[data-account-menu] [role="menuitem"]');
        items[focus === "first" ? 0 : items.length - 1]?.focus();
      });
    }
  };
  const close = () => setAnchor(null);
  const go = (to: string) => {
    close();
    navigate(to);
  };
  const handleLogout = () => {
    close();
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="relative flex items-center self-stretch">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openMenu("first");
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            openMenu("last");
          }
        }}
        className={cn(
          "-mb-px flex h-full items-center gap-1.5 border-b transition-colors hover:text-tinta",
          active ? "border-acento-vivo text-tinta" : "border-transparent",
        )}
      >
        <span className="hidden max-w-[16ch] truncate md:inline">{name}</span>
        <span className="md:hidden">Cuenta</span>
        <svg width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M1 1l4 4 4-4" />
        </svg>
      </button>
      <Menu anchorEl={anchor} open={open} onClose={close} align="right" aria-label="Cuenta" className="w-72">
        <div data-account-menu>
          <div className="border-b border-linea-2 px-4 pb-3 pt-1.5">
            <p className="font-medium text-tinta">{name}</p>
            <p className="text-xs text-tinta-3">
              {[email, roleLabel].filter(Boolean).join(" · ")}
            </p>
          </div>
          <p className="px-4 pb-1 pt-3 text-xs text-tinta-3">Tu cuenta</p>
          {SECTIONS.map((s) => (
            <MenuItem key={s.slug} onClick={() => go(`/dashboard/configuracion/${s.slug}`)}>
              {s.label}
            </MenuItem>
          ))}
          {me?.organization ? (
            <>
              <p className="px-4 pb-1 pt-3 text-xs text-tinta-3">{me.organization.display_name}</p>
              <MenuItem onClick={() => go("/dashboard/configuracion/corredora")}>Datos de la corredora</MenuItem>
              {me.permissions.manage_users ? (
                <MenuItem onClick={() => go("/dashboard/configuracion/equipo")}>Equipo</MenuItem>
              ) : null}
              <MenuItem onClick={() => go("/dashboard/configuracion/catalogos")}>Catálogos</MenuItem>
            </>
          ) : null}
          <div className="mt-2 border-t border-linea-2 pt-2">
            {/* En móvil la cabecera no muestra el botón de tema, así que siempre está también aquí. */}
            <MenuItem
              onClick={() => {
                toggleTheme();
                close();
              }}
            >
              {mode === "dark" ? "Tema claro" : "Tema oscuro"}
            </MenuItem>
            <MenuItem onClick={handleLogout}>Cerrar sesión</MenuItem>
          </div>
        </div>
      </Menu>
    </div>
  );
}
