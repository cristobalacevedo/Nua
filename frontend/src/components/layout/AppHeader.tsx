import React from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { cn } from "../ui";
import { useAppTheme } from "../../theme/AppThemeProvider";
import { formatUF } from "../../utils/formatters";
import { AccountMenu } from "./AccountMenu";
import { NotificationsMenu } from "./NotificationsMenu";

export const NAV_ITEMS = [
  { to: "/dashboard", label: "Resumen", end: true },
  { to: "/dashboard/arriendos", label: "Arriendos" },
  { to: "/dashboard/pagos", label: "Pagos" },
  { to: "/dashboard/propiedades", label: "Propiedades" },
  { to: "/dashboard/personas", label: "Personas" },
  { to: "/dashboard/gastos", label: "Gastos" },
  { to: "/dashboard/riesgo", label: "Riesgo" },
];

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex items-center whitespace-nowrap border-b transition-colors",
    isActive ? "border-tinta text-tinta" : "border-transparent text-tinta-3 hover:text-tinta",
  );

/**
 * Cabecera del Libro: marca, navegación de texto (con scroll horizontal en móvil), valor UF si el
 * backend lo entrega, avisos, cambio de tema y menú de cuenta. Reemplaza a la barra lateral.
 */
export function AppHeader({ ufValue }: { ufValue?: number | null }) {
  const { mode, toggleTheme } = useAppTheme();
  const { pathname } = useLocation();

  return (
    <header className="border-b border-linea">
      <div className="mx-auto flex h-14 max-w-libro items-stretch gap-6 px-4 sm:gap-8 sm:px-8">
        <Link to="/dashboard" className="flex items-center text-[1.6rem] font-semibold leading-none tracking-[-0.04em]" aria-label="Nua, resumen">
          nua
        </Link>
        <nav
          aria-label="Principal"
          className={cn(
            "-mb-px flex min-w-0 flex-1 gap-5 overflow-x-auto pr-6 text-sm sm:gap-6 sm:pr-0",
            "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
            "[mask-image:linear-gradient(to_right,black_80%,transparent)] sm:[mask-image:none]",
          )}
        >
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClass}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-5 text-sm text-tinta-2">
          {ufValue ? (
            <span className="cifra hidden lg:inline" title="Valor UF del día">
              UF ${formatUF(ufValue)}
            </span>
          ) : null}
          <NotificationsMenu />
          {/* En móvil el cambio de tema pasa al menú de cuenta, para dejarle espacio a la navegación. */}
          <button
            type="button"
            onClick={toggleTheme}
            className="hidden underline decoration-linea underline-offset-4 transition-colors hover:decoration-tinta sm:inline"
            aria-label={mode === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
          >
            {mode === "dark" ? "Claro" : "Oscuro"}
          </button>
          <AccountMenu active={pathname.startsWith("/dashboard/configuracion")} />
        </div>
      </div>
    </header>
  );
}
