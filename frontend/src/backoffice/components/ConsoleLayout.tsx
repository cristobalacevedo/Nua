import React, { useEffect, useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { cn } from "../../components/ui";
import { useAppTheme } from "../../theme/AppThemeProvider";
import { goToLogin, signOut } from "../api";
import { useStaffMe } from "../hooks";
import { STAFF_ROLE } from "../labels";
import { isIdle, useConsoleSession } from "../session";

/** La marca de la consola: "nua." y "consola", para que nadie la confunda con la app de una corredora. */
export function ConsoleWordmark({ inverted = false }: { inverted?: boolean }) {
  return (
    <span className="flex items-baseline gap-2">
      <span className="text-[1.6rem] font-semibold leading-none tracking-[-0.04em]">
        nua<span className="text-acento-vivo">.</span>
      </span>
      <span className={cn("text-sm", inverted ? "text-papel/70" : "text-tinta-3")}>consola</span>
    </span>
  );
}

/** Cierra la sesión tras 15 minutos sin actividad (clics, teclas o peticiones a la API). */
export function useIdleLogout() {
  const touch = useConsoleSession((s) => s.touch);
  useEffect(() => {
    const onActivity = () => touch();
    const events = ["pointerdown", "keydown"] as const;
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    const timer = window.setInterval(() => {
      const { access, lastActivity } = useConsoleSession.getState();
      if (access && isIdle(lastActivity)) signOut().then(() => goToLogin("inactividad"));
    }, 15_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
      window.clearInterval(timer);
    };
  }, [touch]);
}

const navClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex items-center whitespace-nowrap border-b transition-colors",
    isActive ? "border-acento-vivo text-papel" : "border-transparent text-papel/70 hover:text-papel",
  );

/**
 * Estructura de la consola (anexos/mockup/consola/base.js): cabecera invertida (tinta sobre papel al
 * revés) con la marca "nua. consola", la navegación según el rol y la cuenta. Sin sesión, al ingreso.
 */
export function ConsoleLayout() {
  const access = useConsoleSession((s) => s.access);
  const me = useStaffMe({ enabled: Boolean(access) });
  const { mode, toggleTheme } = useAppTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  useIdleLogout();
  useEffect(() => setMenu(false), [location.pathname]);

  if (!access) return <Navigate to="/login" replace />;
  const pages = [
    { to: "/", label: "Resumen", end: true },
    { to: "/corredoras", label: "Corredoras" },
    { to: "/planes", label: "Planes" },
    { to: "/auditoria", label: "Auditoría" },
    ...(me.data?.permissions.manage_staff ? [{ to: "/staff", label: "Staff" }] : []),
  ];

  const logout = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-papel text-tinta">
      <a
        href="#contenido"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("contenido")?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:bg-papel focus:px-3 focus:py-1 focus:text-sm"
      >
        Saltar al contenido
      </a>
      <header className="bg-tinta text-papel">
        <div className="mx-auto flex h-14 max-w-libro items-stretch gap-6 px-4 sm:gap-8 sm:px-8">
          <Link to="/" className="flex shrink-0 items-center">
            <ConsoleWordmark inverted />
            {/* El nombre accesible empieza con lo visible ("nua. consola"), como pide WCAG 2.5.3. */}
            <span className="sr-only">, ir al resumen</span>
          </Link>
          <nav aria-label="Principal" className="-mb-px flex min-w-0 flex-1 gap-5 overflow-x-auto text-sm sm:gap-6 [scrollbar-width:none]">
            {pages.map((page) => (
              <NavLink key={page.to} to={page.to} end={page.end} className={navClass}>
                {page.label}
              </NavLink>
            ))}
          </nav>
          <div className="relative flex shrink-0 items-center gap-5 text-sm text-papel/80">
            <button type="button" onClick={toggleTheme} className="tactil hidden underline decoration-papel/40 underline-offset-4 hover:text-papel sm:inline">
              {mode === "dark" ? "Claro" : "Oscuro"}
            </button>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menu}
              onClick={() => setMenu((v) => !v)}
              className="tactil underline decoration-papel/40 underline-offset-4 hover:text-papel"
            >
              {me.data ? me.data.first_name || me.data.email : "Cuenta"}
            </button>
            {menu ? (
              <div role="menu" className="absolute right-0 top-12 z-40 w-64 border border-linea bg-papel py-2 text-sm text-tinta shadow-sm">
                {me.data ? (
                  <p className="px-4 pb-2 text-xs text-tinta-3">
                    {me.data.email} · {STAFF_ROLE[me.data.platform_role].label}
                  </p>
                ) : null}
                <Link role="menuitem" to="/cuenta" className="block px-4 py-1.5 hover:bg-tinta/[0.04]">
                  Mi cuenta
                </Link>
                <button role="menuitem" type="button" onClick={toggleTheme} className="block w-full px-4 py-1.5 text-left hover:bg-tinta/[0.04] sm:hidden">
                  Tema {mode === "dark" ? "claro" : "oscuro"}
                </button>
                <button role="menuitem" type="button" onClick={logout} className="block w-full px-4 py-1.5 text-left hover:bg-tinta/[0.04]">
                  Cerrar sesión
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>
      <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-libro flex-1 px-4 pb-20 pt-8 outline-none sm:px-8">
        <Outlet />
      </main>
      <footer className="border-t border-linea">
        <p className="mx-auto max-w-libro px-4 py-8 text-xs text-tinta-3 sm:px-8">
          Nua · Consola de plataforma. Uso interno del equipo de Nua: la cartera de las corredoras no se ve desde aquí y cada
          acción queda en la auditoría.
        </p>
      </footer>
    </div>
  );
}
