import React, { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { LoadingBlock } from "../components/ui";
import { ConsoleLayout } from "./components/ConsoleLayout";
import LoginPage from "./pages/LoginPage";

const SummaryPage = lazy(() => import("./pages/SummaryPage"));
const OrganizationsPage = lazy(() => import("./pages/OrganizationsPage"));
const PlansPage = lazy(() => import("./pages/PlansPage"));
const AuditPage = lazy(() => import("./pages/AuditPage"));
const StaffPage = lazy(() => import("./pages/StaffPage"));
const AccountPage = lazy(() => import("./pages/AccountPage"));
const StaffActivatePage = lazy(() => import("./pages/StaffActivatePage"));

const page = (element: React.ReactNode) => <Suspense fallback={<LoadingBlock />}>{element}</Suspense>;

/**
 * Rutas de la consola (plan, 4.12), con el estado en la URL como en la app: corredoras con ?tipo=,
 * ?estado=, ?q=, ?corredora=ID y ?nueva=1. Se exportan aparte para probarlas con un MemoryRouter.
 */
export function ConsoleRoutes(): React.ReactElement {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/activar" element={page(<StaffActivatePage />)} />
      <Route element={<ConsoleLayout />}>
        <Route index element={page(<SummaryPage />)} />
        <Route path="corredoras" element={page(<OrganizationsPage />)} />
        <Route path="planes" element={page(<PlansPage />)} />
        <Route path="auditoria" element={page(<AuditPage />)} />
        <Route path="staff" element={page(<StaffPage />)} />
        <Route path="cuenta" element={page(<AccountPage />)} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
