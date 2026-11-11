import React from "react";
import { cn } from "./cn";

export interface FilterOption<V extends string> {
  value: V;
  label: React.ReactNode;
  /** Conteo que se muestra en mono junto a la etiqueta. */
  count?: number;
}

interface FilterTabsProps<V extends string> {
  options: FilterOption<V>[];
  value: V;
  onChange: (value: V) => void;
  /** Nombre accesible del grupo, p. ej. "Filtrar contratos". */
  "aria-label": string;
  className?: string;
}

/**
 * Filtros de texto subrayado del Libro ("Vigentes 21 · Por terminar 2 · Todos 23").
 * Son botones con `aria-pressed`, no pestañas: cambian qué filas muestra la misma tabla.
 * Para que el filtro quede en la URL, combínalo con `useUrlState`.
 */
export function FilterTabs<V extends string>({ options, value, onChange, className, ...aria }: FilterTabsProps<V>) {
  return (
    <div role="group" aria-label={aria["aria-label"]} className={cn("flex flex-wrap gap-x-5 gap-y-1 text-sm", className)}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "tactil whitespace-nowrap decoration-1 underline-offset-[6px] transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento focus-visible:ring-offset-2 focus-visible:ring-offset-papel",
              selected ? "text-tinta underline decoration-acento-vivo" : "text-tinta-3 hover:text-tinta",
            )}
          >
            {option.label}
            {/* El espacio va fuera del span para que el nombre accesible sea "Vigentes 21" y no "Vigentes21". */}
            {option.count !== undefined ? (
              <>
                {" "}
                <span className="cifra text-tinta-3">{option.count}</span>
              </>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
