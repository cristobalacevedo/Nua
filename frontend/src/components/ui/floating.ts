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
}

/**
 * Calcula la posición `fixed` de un panel flotante (menú, lista de opciones) respecto de su ancla,
 * abriéndolo hacia arriba si no cabe abajo. Se recalcula al hacer scroll o cambiar el tamaño.
 */
export function useFloatingPosition(anchor: HTMLElement | null, open: boolean, { align = "left", offset = 6, preferredHeight = 288 }: Options = {}) {
  const [pos, setPos] = useState<FloatingPosition | null>(null);

  const update = useCallback(() => {
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const below = vh - r.bottom - offset - 8;
    const above = r.top - offset - 8;
    const openUp = below < Math.min(preferredHeight, 180) && above > below;
    const maxHeight = Math.max(120, Math.min(preferredHeight, openUp ? above : below));
    const next: FloatingPosition = { width: r.width, maxHeight };
    if (openUp) next.bottom = vh - r.top + offset;
    else next.top = r.bottom + offset;
    if (align === "right") next.right = Math.max(8, vw - r.right);
    else next.left = Math.max(8, r.left);
    setPos(next);
  }, [anchor, offset, preferredHeight, align]);

  useLayoutEffect(() => {
    if (!open) return;
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, update]);

  return pos;
}
