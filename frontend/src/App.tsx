import React, { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { Spinner } from "./components/ui";
import LoginForm from "./components/LoginForm.tsx";
import MainLayout from "./components/MainLayout.tsx";
import NotFound from "./pages/NotFound.tsx";
import ErrorBoundary from "./components/ErrorBoundary.tsx";
import { useAuthStore } from "./store/useAuthStore.ts";

// Páginas con carga diferida
const Dashboard = lazy(() => import("./pages/Dashboard.tsx"));
const DashboardV1 = lazy(() => import("./pages/DashboardV1.tsx"));
const CreateLandlord = lazy(() => import("./pages/person/CreateLandlord.tsx"));
const CreateRenter = lazy(() => import("./pages/person/CreateRenter.tsx"));
const PeoplePage = lazy(() => import("./pages/person/PeoplePage.tsx"));
const CreateProperty = lazy(() => import("./pages/property/CreateProperty.tsx"));
const PropertyList = lazy(() => import("./pages/property/PropertyList.tsx"));
const ExpenseList = lazy(() => import("./pages/property/ExpenseList.tsx"));
const CreateRental = lazy(() => import("./pages/rental/CreateRental.tsx"));
const RentalList = lazy(() => import("./pages/rental/RentalList.tsx"));
const PaymentList = lazy(() => import("./pages/rental/PaymentList.tsx"));
const PaymentsPage = lazy(() => import("./pages/rental/PaymentsPage.tsx"));
const Settings = lazy(() => import("./pages/Settings.tsx"));
const ScoringSimulator = lazy(() => import("./pages/scoring/ScoringSimulator.tsx"));
const KitPage = lazy(() => import("./pages/dev/KitPage.tsx"));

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

  if (!token) return <Navigate to="/login" replace />;
  // Con el token vencido se va al login avisando; el login es quien limpia la sesión vencida.
  // (Si se cerrara aquí, el token pasaría a null antes de navegar y se perdería el aviso.)
  if (isTokenExpired(token)) return <Navigate to="/login?motivo=expirada" replace />;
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
        <Route path="v1" element={page(<DashboardV1 />)} />

        <Route path="arriendos" element={page(<RentalList />)} />
        <Route path="arriendos/nuevo" element={page(<CreateRental />)} />
        <Route path="arriendos/:id/pagos" element={page(<PaymentList />)} />
        <Route path="pagos" element={page(<PaymentsPage />)} />

        <Route path="propiedades" element={page(<PropertyList />)} />
        <Route path="propiedades/nuevo" element={page(<CreateProperty />)} />
        <Route path="propiedades/lista" element={<RedirectTo to="/dashboard/propiedades" />} />

        <Route path="personas" element={page(<PeoplePage />)} />
        <Route path="personas/propietarios" element={<RedirectTo to="/dashboard/personas" search="tipo=propietarios" />} />
        <Route path="personas/arrendatarios" element={<RedirectTo to="/dashboard/personas" search="tipo=arrendatarios" />} />
        <Route path="personas/propietarios/nuevo" element={page(<CreateLandlord />)} />
        <Route path="personas/arrendatarios/nuevo" element={page(<CreateRenter />)} />

        <Route path="gastos" element={page(<ExpenseList />)} />

        <Route path="riesgo" element={page(<ScoringSimulator />)} />
        <Route path="scoring-ia" element={<RedirectTo to="/dashboard/riesgo" />} />

        <Route path="configuracion" element={<Navigate to="/dashboard/configuracion/cuenta" replace />} />
        <Route path="configuracion/:seccion" element={page(<Settings />)} />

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
