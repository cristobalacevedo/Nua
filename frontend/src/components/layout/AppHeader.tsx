import React, { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Wordmark, cn } from "../ui";
import { useAppTheme } from "../../theme/AppThemeProvider";
import { useHasRisk } from "../../hooks/useMe";
import { formatUF } from "../../utils/formatters";
import { formatDayMonth, formatShortDate } from "../../utils/dates";
import { prefersReducedMotion } from "../../utils/motion";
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
    isActive ? "border-acento-vivo text-tinta" : "border-transparent text-tinta-3 hover:text-tinta",
  );

/** Borde difuminado de la navegación en el lado donde quedan ítems ocultos. */
const FADES = {
  none: undefined,
  right: "linear-gradient(to right, black 80%, transparent)",
  left: "linear-gradient(to right, transparent, black 20%)",
  both: "linear-gradient(to right, transparent, black 15%, black 85%, transparent)",
};

/**
 * Bajo 1024 px la navegación no cabe y se desplaza a lo ancho (a 320 px se ve un ítem de siete).
 * Al cambiar de página la barra se mueve hasta el ítem activo, para que se vea dónde se está, y se
 * difumina el lado que esconde ítems.
 */
function useScrollableNav(pathname: string) {
  const ref = useRef<HTMLElement>(null);
  const [fade, setFade] = useState<keyof typeof FADES>("none");

  useEffect(() => {
    const nav = ref.current;
    if (!nav) return;
    const update = () => {
      const left = nav.scrollLeft > 2;
      const right = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2;
      setFade(left && right ? "both" : left ? "left" : right ? "right" : "none");
    };
    update();
    nav.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      nav.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  useEffect(() => {
    const nav = ref.current;
    const link = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !link || nav.scrollWidth <= nav.clientWidth) return;
    const offset = link.getBoundingClientRect().left - nav.getBoundingClientRect().left + nav.scrollLeft;
    nav.scrollTo?.({
      left: Math.max(0, offset - (nav.clientWidth - link.offsetWidth) / 2),
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, [pathname]);

  return { ref, mask: FADES[fade] };
}

/**
 * Cabecera del Libro: marca, navegación de texto (con scroll horizontal en móvil), valor UF si el
 * backend lo entrega, avisos, cambio de tema y menú de cuenta. Reemplaza a la barra lateral.
 */
export function AppHeader({ ufValue, ufStaleDate }: { ufValue?: number | null; ufStaleDate?: string | null }) {
  const { mode, toggleTheme } = useAppTheme();
  const { pathname } = useLocation();
  const nav = useScrollableNav(pathname);
  // "Riesgo" no aparece si el plan de la corredora no lo incluye (plan de la consola, 4.6).
  const hasRisk = useHasRisk();
  const items = hasRisk ? NAV_ITEMS : NAV_ITEMS.filter((item) => item.to !== "/dashboard/riesgo");

  return (
    <header className="border-b border-linea">
      <div className="mx-auto flex h-14 max-w-libro items-stretch gap-6 px-4 sm:gap-8 sm:px-8">
        <Link to="/dashboard" className="flex items-center" aria-label="Nua, resumen">
          <Wordmark />
        </Link>
        <nav
          ref={nav.ref}
          aria-label="Principal"
          className={cn(
            "-mb-px flex min-w-0 flex-1 gap-5 overflow-x-auto text-sm sm:gap-6",
            "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          )}
          style={{ maskImage: nav.mask, WebkitMaskImage: nav.mask }}
        >
          {items.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClass}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-5 text-sm text-tinta-2">
          {ufValue ? (
            // Sin respuesta de las fuentes, el backend entrega la última UF guardada: se indica su día.
            <span
              className="hidden lg:inline"
              title={ufStaleDate ? `Último valor UF disponible, del ${formatDayMonth(ufStaleDate)}` : "Valor UF del día"}
            >
              <span className="cifra">UF ${formatUF(ufValue)}</span>
              {ufStaleDate ? <span className="text-tinta-3"> al {formatShortDate(ufStaleDate)}</span> : null}
            </span>
          ) : null}
          <NotificationsMenu />
          {/* En móvil el cambio de tema pasa al menú de cuenta, para dejarle espacio a la navegación. */}
          <button
            type="button"
            onClick={toggleTheme}
            className="tactil hidden underline decoration-linea underline-offset-4 transition-colors hover:decoration-acento sm:inline"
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
