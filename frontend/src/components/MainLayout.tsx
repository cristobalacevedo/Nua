import React from "react";
import { Outlet } from "react-router-dom";
import { AppHeader } from "./layout/AppHeader";
import { AppFooter } from "./layout/AppFooter";
import { useUf } from "../hooks/useDashboard";

/**
 * Estructura de las páginas privadas con el diseño "Libro": cabecera con navegación superior,
 * contenido centrado en el ancho del libro y pie. Reemplaza a la barra lateral anterior.
 */
const MainLayout: React.FC = () => {
  // La UF de hoy en la cabecera (api/uf/, con caché diaria en el backend).
  const uf = useUf();
  return (
    <div className="flex min-h-screen flex-col bg-papel text-tinta">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:bg-papel focus:px-3 focus:py-1 focus:text-sm"
      >
        Saltar al contenido
      </a>
      <AppHeader ufValue={uf.data?.value} />
      <main id="contenido" className="mx-auto w-full max-w-libro flex-1 px-4 pb-20 pt-8 sm:px-8">
        <Outlet />
      </main>
      <AppFooter />
    </div>
  );
};

export default MainLayout;
