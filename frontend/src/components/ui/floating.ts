import { useCallback, useLayoutEffect, useState } from "react";

export interface FloatingPosition {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
  width: number;
  maxHeight: number;
}

interface Options {
  /** Alinear el panel al borde izquierdo o derecho del ancla. */
  align?: "left" | "right";
  /** Separación en px entre el ancla y el panel. */
  offset?: number;
  /** Alto máximo preferido del panel. */
  preferredHeight?: number;
  /** Si abajo queda menos que esto (y arriba hay más), el panel se abre hacia arriba. */
  flipBelow?: number;
}

/**
 * Calcula la posición `fixed` de un panel flotante (menú, lista de opciones) respecto de su ancla,
 * abriéndolo hacia arriba si no cabe abajo. Se recalcula al hacer scroll, al cambiar el tamaño y al
 * terminar una animación o transición: si se abre mientras el panel lateral todavía entra
 * (`animate-slide-in-right`), el ancla se mueve sin scroll y la lista quedaba fuera de la pantalla.
 */
export function useFloatingPosition(anchor: HTMLElement | null, open: boolean, { align = "left", offset = 6, preferredHeight = 288, flipBelow = 180 }: Options = {}) {
  const [pos, setPos] = useState<FloatingPosition | null>(null);

  const update = useCallback(() => {
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const below = vh - r.bottom - offset - 8;
    const above = r.top - offset - 8;
    const openUp = below < Math.min(preferredHeight, flipBelow) && above > below;
    const maxHeight = Math.max(120, Math.min(preferredHeight, openUp ? above : below));
    const next: FloatingPosition = { width: r.width, maxHeight };
    if (openUp) next.bottom = vh - r.top + offset;
    else next.top = r.bottom + offset;
    if (align === "right") next.right = Math.max(8, vw - r.right);
    else next.left = Math.max(8, r.left);
    setPos(next);
  }, [anchor, offset, preferredHeight, flipBelow, align]);

  useLayoutEffect(() => {
    if (!open) return;
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    window.addEventListener("animationend", update, true);
    window.addEventListener("transitionend", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("animationend", update, true);
      window.removeEventListener("transitionend", update, true);
    };
  }, [open, update]);

  return pos;
}
