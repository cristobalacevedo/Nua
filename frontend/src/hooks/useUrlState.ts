import { useCallback, useRef } from "react";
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
