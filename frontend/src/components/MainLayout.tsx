import React from "react";
import { Outlet } from "react-router-dom";
import { AppHeader } from "./layout/AppHeader";
import { AppFooter } from "./layout/AppFooter";
import { SubscriptionBanner } from "./layout/SubscriptionBanner";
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
      {/* Enfoca el contenido sin agregar "#contenido" a la URL: con el fragmento, volver atrás
          al cerrar un panel hacía que el navegador le quitara el foco al botón que lo abrió. */}
      <a
        href="#contenido"
        onClick={(e) => {
          e.preventDefault();
          const main = document.getElementById("contenido");
          main?.focus();
          main?.scrollIntoView();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:bg-papel focus:px-3 focus:py-1 focus:text-sm"
      >
        Saltar al contenido
      </a>
      <AppHeader ufValue={uf.data?.value} ufStaleDate={uf.data?.stale ? uf.data.value_date : null} />
      {/* Prueba, pago pendiente o cuenta suspendida (plan de la consola, 4.6). */}
      <SubscriptionBanner />
      <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-libro flex-1 px-4 pb-20 pt-8 outline-none sm:px-8">
        <Outlet />
      </main>
      <AppFooter />
    </div>
  );
};

export default MainLayout;
