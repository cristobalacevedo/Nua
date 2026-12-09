import { useCallback, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

/**
 * Panel lateral guardado en la URL (?arriendo=12): `open` agrega una entrada al historial, así
 * "atrás" lo cierra; `close` vuelve atrás si se abrió aquí o, si se llegó con el enlace, quita el
 * parámetro sin salir de la página.
 */
export function useUrlPanel(key: string) {
  const navigate = useNavigate();
  const [value, push] = useUrlState(key, "", { replace: false });
  const [, replace] = useUrlState(key, "");
  const openedHere = useRef(false);
  const open = useCallback(
    (next: string | number) => {
      openedHere.current = true;
      push(String(next));
    },
    [push],
  );
  const close = useCallback(() => {
    if (openedHere.current) {
      openedHere.current = false;
      navigate(-1);
    } else {
      replace(null);
    }
  }, [navigate, replace]);
  return [value, open, close] as const;
}

interface UrlStateOptions {
  /**
   * true (por defecto) reemplaza la entrada del historial: cambiar un filtro no agrega pasos al
   * botón "atrás". Usa false para abrir una ficha, así "atrás" la cierra.
   */
  replace?: boolean;
}

/**
 * El último cambio de la URL que todavía no llega al render (DEF-27). `setSearchParams` le pasa a la función
 * los parámetros del último render, y react-router 7 navega dentro de una transición: si se cambian dos filtros
 * seguidos (la categoría y enseguida la propiedad), el segundo partía de la URL anterior y deshacía el primero.
 * Mientras el render no lo muestre, el siguiente cambio parte de él.
 */
let pendingWrite: { before: string; after: string } | null = null;

/**
 * Estado guardado en un parámetro de la URL (?filtro=atrasados, ?arriendo=12), para que un enlace
 * abra la página igual y se pueda compartir. Con el valor por defecto, el parámetro se quita.
 */
export function useUrlState(key: string, defaultValue = "", { replace = true }: UrlStateOptions = {}) {
  const [params, setParams] = useSearchParams();
  const value = params.get(key) ?? defaultValue;

  // Cuando el render ya muestra el cambio pendiente, se olvida (después, "atrás" puede volver a la URL anterior).
  const rendered = params.toString();
  useEffect(() => {
    if (pendingWrite?.after === rendered) pendingWrite = null;
  }, [rendered]);

  const setValue = useCallback(
    (next: string | null) => {
      setParams(
        (current) => {
          const now = current.toString();
          const updated = new URLSearchParams(pendingWrite?.before === now ? pendingWrite.after : now);
          if (next === null || next === "" || next === defaultValue) updated.delete(key);
          else updated.set(key, next);
          pendingWrite = { before: now, after: updated.toString() };
          return updated;
        },
        { replace },
      );
    },
    [key, defaultValue, replace, setParams],
  );

  return [value, setValue] as const;
}
