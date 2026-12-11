import React, { lazy, Suspense, useRef } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { Spinner } from "./components/ui";
import LoginForm from "./components/LoginForm.tsx";
import MainLayout from "./components/MainLayout.tsx";
import NotFound from "./pages/NotFound.tsx";
import ErrorBoundary from "./components/ErrorBoundary.tsx";
import { useAuthStore } from "./store/useAuthStore.ts";
import { loginPath } from "./utils/returnTo.ts";

// Páginas con carga diferida
const Dashboard = lazy(() => import("./pages/Dashboard.tsx"));
const PeoplePage = lazy(() => import("./pages/person/PeoplePage.tsx"));
const PropertiesPage = lazy(() => import("./pages/property/PropertiesPage.tsx"));
const ExpensesPage = lazy(() => import("./pages/expense/ExpensesPage.tsx"));
const RentalsPage = lazy(() => import("./pages/rental/RentalsPage.tsx"));
const PaymentsPage = lazy(() => import("./pages/rental/PaymentsPage.tsx"));
const ReconciliationPage = lazy(() => import("./pages/reconciliation/ReconciliationPage.tsx"));
const SettingsPage = lazy(() => import("./pages/settings/SettingsPage.tsx"));
const RiskPage = lazy(() => import("./pages/scoring/RiskPage.tsx"));
const KitPage = lazy(() => import("./pages/dev/KitPage.tsx"));
const ActivatePage = lazy(() => import("./pages/ActivatePage.tsx"));

export function isTokenExpired(token: string | null): boolean {
  if (!token) return true;
  try {
    const base64Url = token.split(".")[1];
    if (!base64Url) return true;
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64));
    if (!payload.exp) return false;
    return Date.now() >= payload.exp * 1000;
  } catch {
    return true;
  }
}

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((state) => state.token);
  const location = useLocation();
  // Si tuvo sesión y ya no, la cerró quien la usaba ("Cerrar sesión"): el ingreso no recuerda la página.
  const hadSession = useRef(Boolean(token));
  if (token) hadSession.current = true;

  // Sin sesión desde el principio (p. ej. un enlace a una ficha), ?volver= lleva a la página tras ingresar (DEF-25).
  if (!token) return <Navigate to={hadSession.current ? "/login" : loginPath(null, location)} replace />;
  // Con el token vencido se va al login avisando; el login es quien limpia la sesión vencida.
  // (Si se cerrara aquí, el token pasaría a null antes de navegar y se perdería el aviso.)
  if (isTokenExpired(token)) return <Navigate to={loginPath("expirada", location)} replace />;
  return <>{children}</>;
}

const PageLoader = () => (
  <div className="flex min-h-[50vh] items-center justify-center">
    <Spinner label="Cargando página" className="h-8 w-8 text-tinta-3" />
  </div>
);

const page = (element: React.ReactNode) => <Suspense fallback={<PageLoader />}>{element}</Suspense>;

/** Redirige conservando los parámetros de la URL actual y sumando los propios. */
function RedirectTo({ to, search = "" }: { to: string; search?: string }) {
  const { search: current } = useLocation();
  const params = new URLSearchParams(current);
  new URLSearchParams(search).forEach((v, k) => params.set(k, v));
  const query = params.toString();
  return <Navigate to={`${to}${query ? `?${query}` : ""}`} replace />;
}

/**
 * Rutas de la app. Se exportan aparte de App para poder probarlas con un MemoryRouter.
 * Las rutas antiguas (propiedades/lista, personas/propietarios, scoring-ia…) redirigen a las nuevas.
 */
export function AppRoutes(): React.ReactElement {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<LoginForm />} />
      {/* Activación y restablecimiento por enlace (/activar#uid.token): pública. */}
      <Route path="/activar" element={page(<ActivatePage />)} />

      {/* Guía de estilo del kit "Libro": solo en desarrollo, no llega al build de producción. */}
      {import.meta.env.DEV ? <Route path="/dev/kit" element={page(<KitPage />)} /> : null}

      <Route
        path="/dashboard"
        element={
          <PrivateRoute>
            <MainLayout />
          </PrivateRoute>
        }
      >
        <Route index element={page(<Dashboard />)} />
        {/* El resumen anterior (fases 0 a 2) ya no existe: el enlace viejo lleva al Resumen. */}
        <Route path="v1" element={<Navigate to="/dashboard" replace />} />

        <Route path="arriendos" element={page(<RentalsPage />)} />
        <Route path="arriendos/nuevo" element={<RedirectTo to="/dashboard/arriendos" search="nuevo=1" />} />
        {/* Misma página que Pagos, con las cuotas de un contrato. */}
        <Route path="arriendos/:id/pagos" element={page(<PaymentsPage />)} />
        <Route path="pagos" element={page(<PaymentsPage />)} />
        <Route path="pagos/conciliacion" element={page(<ReconciliationPage />)} />

        <Route path="propiedades" element={page(<PropertiesPage />)} />
        <Route path="propiedades/nuevo" element={<RedirectTo to="/dashboard/propiedades" search="nueva=1" />} />
        <Route path="propiedades/lista" element={<RedirectTo to="/dashboard/propiedades" />} />

        <Route path="personas" element={page(<PeoplePage />)} />
        <Route path="personas/propietarios" element={<RedirectTo to="/dashboard/personas" search="tipo=propietarios" />} />
        <Route path="personas/arrendatarios" element={<RedirectTo to="/dashboard/personas" search="tipo=arrendatarios" />} />
        <Route
          path="personas/propietarios/nuevo"
          element={<RedirectTo to="/dashboard/personas" search="tipo=propietarios&nuevo=propietario" />}
        />
        <Route
          path="personas/arrendatarios/nuevo"
          element={<RedirectTo to="/dashboard/personas" search="tipo=arrendatarios&nuevo=arrendatario" />}
        />

        <Route path="gastos" element={page(<ExpensesPage />)} />

        <Route path="riesgo" element={page(<RiskPage />)} />
        <Route path="scoring-ia" element={<RedirectTo to="/dashboard/riesgo" />} />

        <Route path="configuracion" element={<Navigate to="/dashboard/configuracion/cuenta" replace />} />
        <Route path="configuracion/:seccion" element={page(<SettingsPage />)} />

        <Route path="*" element={<NotFound />} />
      </Route>

      <Route
        path="*"
        element={
          <div className="min-h-screen bg-papel">
            <div className="mx-auto max-w-libro px-4 py-8 sm:px-8">
              <NotFound />
            </div>
          </div>
        }
      />
    </Routes>
  );
}

export default function App(): React.ReactElement {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
