import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

interface UrlStateOptions {
  /**
   * true (por defecto) reemplaza la entrada del historial: cambiar un filtro no agrega pasos al
   * botón "atrás". Usa false para abrir una ficha, así "atrás" la cierra.
   */
  replace?: boolean;
}

/**
 * Estado guardado en un parámetro de la URL (?filtro=atrasados, ?arriendo=12), para que un enlace
 * abra la página igual y se pueda compartir. Con el valor por defecto, el parámetro se quita.
 */
export function useUrlState(key: string, defaultValue = "", { replace = true }: UrlStateOptions = {}) {
  const [params, setParams] = useSearchParams();
  const value = params.get(key) ?? defaultValue;

  const setValue = useCallback(
    (next: string | null) => {
      setParams(
        (current) => {
          const updated = new URLSearchParams(current);
          if (next === null || next === "" || next === defaultValue) updated.delete(key);
          else updated.set(key, next);
          return updated;
        },
        { replace },
      );
    },
    [key, defaultValue, replace, setParams],
  );

  return [value, setValue] as const;
}
