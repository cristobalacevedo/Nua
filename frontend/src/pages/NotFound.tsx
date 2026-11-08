import React from "react";
import { Link } from "react-router-dom";
import { buttonClasses } from "../components/ui";

/** Página 404 con el estilo del Libro. */
const NotFound: React.FC = () => {
  return (
    // Sin márgenes propios: dentro del layout los pone <main>; fuera, App.tsx lo envuelve.
    <div className="flex min-h-[60vh] items-center text-tinta">
      <div className="w-full">
        <p className="cifra text-sm text-tinta-3">404</p>
        <h1 className="mt-2 text-[2.75rem] font-light leading-none tracking-[-0.035em] sm:text-7xl">Página no encontrada</h1>
        <p className="mt-7 max-w-[34em] text-[1.35rem] font-light leading-snug tracking-[-0.01em] text-tinta-2 sm:text-2xl">
          La dirección no existe o la página cambió de lugar. Revisa el enlace o vuelve al resumen.
        </p>
        <Link to="/dashboard" className={buttonClasses({ className: "mt-9" })}>
          Volver al resumen
        </Link>
      </div>
    </div>
  );
};

export default NotFound;
