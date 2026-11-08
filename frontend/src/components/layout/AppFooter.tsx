import React from "react";
import { version } from "../../../package.json";

/** Pie del Libro: nombre del producto y versión del frontend. */
export function AppFooter() {
  return (
    <footer className="border-t border-linea">
      <div className="mx-auto flex max-w-libro flex-wrap justify-between gap-x-8 gap-y-2 px-4 py-8 text-xs text-tinta-3 sm:px-8">
        <p>© 2026 Nua · Gestión de arriendos para corredoras de propiedades</p>
        <p>
          Versión <span className="cifra">{version}</span>
        </p>
      </div>
    </footer>
  );
}
