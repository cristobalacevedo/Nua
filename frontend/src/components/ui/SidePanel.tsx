import React, { createContext, useContext, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Nivel de anidación: un panel abierto desde otro (p. ej. crear un arrendatario sin salir del
 * contrato) queda encima, con su fondo tapando al de abajo. Llega por contexto, que cruza el portal.
 */
const PanelLevel = createContext(0);

/** Paneles abiertos: solo el de más arriba atiende Escape y Tab. */
const openPanels: { id: symbol; level: number }[] = [];
const isTopPanel = (id: symbol) => {
  let top: { id: symbol; level: number } | undefined;
  for (const panel of openPanels) if (!top || panel.level >= top.level) top = panel;
  return top?.id === id;
};

/** El scroll de la página se bloquea con el primer panel y se libera al cerrar el último. */
let scrollLocks = 0;
let overflowBeforeLock = "";

export interface SidePanelProps {
  open: boolean;
  onClose: () => void;
  /** Texto chico arriba a la izquierda, p. ej. "Ficha del arriendo". */
  label: React.ReactNode;
  /** Título grande del panel (la dirección, el nombre de la persona…). */
  title: React.ReactNode;
  /** Línea bajo el título, p. ej. la comuna. */
  subtitle?: React.ReactNode;
  /** Barra inferior de acciones. */
  footer?: React.ReactNode;
  /** "wide" para formularios largos. */
  width?: "normal" | "wide";
  /** Impide cerrar con Escape o con clic en el fondo (p. ej. mientras se guarda). */
  disableDismiss?: boolean;
  children?: React.ReactNode;
}

/**
 * Panel lateral del Libro para fichas y formularios. Atrapa el foco mientras está abierto, cierra
 * con Escape o con clic en el fondo, bloquea el scroll de la página y devuelve el foco al elemento
 * que lo abrió.
 */
export function SidePanel({ open, onClose, label, title, subtitle, footer, width = "normal", disableDismiss, children }: SidePanelProps) {
  const titleId = useId();
  const level = useContext(PanelLevel);
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dismissRef = useRef(disableDismiss);
  dismissRef.current = disableDismiss;

  useEffect(() => {
    if (!open) return;
    const id = Symbol("panel");
    openPanels.push({ id, level });
    const previouslyFocused = document.activeElement as HTMLElement | null;
    if (scrollLocks++ === 0) {
      overflowBeforeLock = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    const panel = panelRef.current;
    panel?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (!isTopPanel(id)) return;
      if (e.key === "Escape" && !dismissRef.current) {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab" && panel) {
        const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (items.length === 0) {
          e.preventDefault();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        if (e.shiftKey && (active === first || active === panel)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      openPanels.splice(
        openPanels.findIndex((p) => p.id === id),
        1,
      );
      if (--scrollLocks === 0) document.body.style.overflow = overflowBeforeLock;
      if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus({ preventScroll: true });
    };
  }, [open, level]);

  if (!open) return null;

  // Cada nivel queda sobre el anterior: su fondo tapa (y bloquea) al panel de abajo.
  const stacked = level > 0 ? { backdrop: { zIndex: 40 + level * 20 }, panel: { zIndex: 50 + level * 20 } } : null;

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-40 bg-tinta/20 animate-fade-in"
        style={stacked?.backdrop}
        aria-hidden="true"
        onClick={() => !disableDismiss && onClose()}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={stacked?.panel}
        className={cn(
          "fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-linea bg-hoja text-tinta outline-none",
          "animate-slide-in-right motion-reduce:animate-none",
          width === "wide" ? "max-w-[600px]" : "max-w-[460px]",
        )}
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-linea px-6">
          <span className="text-sm text-tinta-3">{label}</span>
          <button
            type="button"
            onClick={onClose}
            disabled={disableDismiss}
            className="tactil text-sm underline decoration-linea underline-offset-4 transition-colors hover:decoration-acento disabled:opacity-45"
          >
            Cerrar
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 pb-10 pt-8">
          <h2 id={titleId} className="text-[1.85rem] font-normal leading-tight tracking-[-0.02em]">
            {title}
          </h2>
          {subtitle ? <p className="mt-1 text-sm text-tinta-3">{subtitle}</p> : null}
          <PanelLevel.Provider value={level + 1}>{children}</PanelLevel.Provider>
        </div>
        {footer ? (
          <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-linea px-6 py-4">
            <PanelLevel.Provider value={level + 1}>{footer}</PanelLevel.Provider>
          </div>
        ) : null}
      </div>
    </>,
    document.body,
  );
}
