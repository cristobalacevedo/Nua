import React, { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Spinner } from "./components/ui";
import LoginForm from "./components/LoginForm.tsx";
import MainLayout from "./components/MainLayout.tsx";
import NotFound from "./pages/NotFound.tsx";
import ErrorBoundary from "./components/ErrorBoundary.tsx";
import { useAuthStore } from "./store/useAuthStore.ts";

// Lazy-loaded components for subpages
const Dashboard = lazy(() => import("./pages/Dashboard.tsx"));
const DashboardV1 = lazy(() => import("./pages/DashboardV1.tsx"));
const Landlord = lazy(() => import("./pages/person/Landlord.tsx"));
const CreateLandlord = lazy(() => import("./pages/person/CreateLandlord.tsx"));
const Renter = lazy(() => import("./pages/person/Renter.tsx"));
const CreateRenter = lazy(() => import("./pages/person/CreateRenter.tsx"));
const CreateProperty = lazy(() => import("./pages/property/CreateProperty.tsx"));
const PropertyList = lazy(() => import("./pages/property/PropertyList.tsx"));
const ExpenseList = lazy(() => import("./pages/property/ExpenseList.tsx"));
const CreateRental = lazy(() => import("./pages/rental/CreateRental.tsx"));
const RentalList = lazy(() => import("./pages/rental/RentalList.tsx"));
const PaymentList = lazy(() => import("./pages/rental/PaymentList.tsx"));
const Settings = lazy(() => import("./pages/Settings.tsx"));
const ScoringSimulator = lazy(() => import("./pages/scoring/ScoringSimulator.tsx"));
const KitPage = lazy(() => import("./pages/dev/KitPage.tsx"));

interface PrivateRouteProps {
  children: React.ReactNode;
}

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

function PrivateRoute({ children }: PrivateRouteProps) {
  const token = useAuthStore((state) => state.token);
  const logout = useAuthStore((state) => state.logout);

  if (!token || isTokenExpired(token)) {
    if (token) {
      logout();
    }
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

// Fallback loader while page components are fetched
const PageLoader = () => (
  <div className="flex min-h-[50vh] items-center justify-center">
    <Spinner label="Cargando página" className="h-8 w-8 text-tinta-3" />
  </div>
);

export default function App(): React.ReactElement {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" />} />
          <Route path="/login" element={<LoginForm />} />

          {/* Guía de estilo del kit "Libro": solo en desarrollo, no llega al build de producción. */}
          {import.meta.env.DEV ? (
            <Route
              path="/dev/kit"
              element={
                <Suspense fallback={<PageLoader />}>
                  <KitPage />
                </Suspense>
              }
            />
          ) : null}

          {/* Protected routes */}
          <Route
            path="/dashboard"
            element={ 
              <PrivateRoute>
                <MainLayout />
              </PrivateRoute>
            }
          >
            <Route
              index
              element={
                <Suspense fallback={<PageLoader />}>
                  <Dashboard />
                </Suspense>
              }
            />
            <Route
              path="v1"
              element={
                <Suspense fallback={<PageLoader />}>
                  <DashboardV1 />
                </Suspense>
              }
            />
            <Route
              path="personas/propietarios"
              element={
                <Suspense fallback={<PageLoader />}>
                  <Landlord />
                </Suspense>
              }
            />
            <Route
              path="personas/propietarios/nuevo"
              element={
                <Suspense fallback={<PageLoader />}>
                  <CreateLandlord />
                </Suspense>
              }
            />
            <Route
              path="propiedades/lista"
              element={
                <Suspense fallback={<PageLoader />}>
                  <PropertyList />
                </Suspense>
              }
            />
            <Route
              path="propiedades/nuevo"
              element={
                <Suspense fallback={<PageLoader />}>
                  <CreateProperty />
                </Suspense>
              }
            />
            <Route
              path="gastos"
              element={
                <Suspense fallback={<PageLoader />}>
                  <ExpenseList />
                </Suspense>
              }
            />
            <Route
              path="personas/arrendatarios"
              element={
                <Suspense fallback={<PageLoader />}>
                  <Renter />
                </Suspense>
              }
            />
            <Route
              path="personas/arrendatarios/nuevo"
              element={
                <Suspense fallback={<PageLoader />}>
                  <CreateRenter />
                </Suspense>
              }
            />
            <Route
              path="arriendos"
              element={
                <Suspense fallback={<PageLoader />}>
                  <RentalList />
                </Suspense>
              }
            />
            <Route
              path="arriendos/:id/pagos"
              element={
                <Suspense fallback={<PageLoader />}>
                  <PaymentList />
                </Suspense>
              }
            />
            <Route
              path="arriendos/nuevo"
              element={
                <Suspense fallback={<PageLoader />}>
                  <CreateRental />
                </Suspense>
              }
            />
            <Route
              path="scoring-ia"
              element={
                <Suspense fallback={<PageLoader />}>
                  <ScoringSimulator />
                </Suspense>
              }
            />
            <Route
              path="configuracion"
              element={
                <Suspense fallback={<PageLoader />}>
                  <Settings />
                </Suspense>
              }
            />
            
            {/* Catch-all for dashboard children */}
            <Route path="*" element={<NotFound />} />
          </Route>

          {/* Global Catch-all */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

