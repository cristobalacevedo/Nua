import React, { createContext, useContext, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";

type DialogSize = "xs" | "sm" | "md" | "lg" | "xl";

const sizeClasses: Record<DialogSize, string> = {
  xs: "max-w-sm",
  sm: "max-w-lg",
  md: "max-w-2xl",
  lg: "max-w-4xl",
  xl: "max-w-6xl",
};

const DialogContext = createContext<{ titleId: string; onClose?: () => void }>({ titleId: "" });

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Diálogos abiertos, en orden: solo el de más arriba atiende Escape y Tab (como SidePanel). */
const openDialogs: symbol[] = [];

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  size?: DialogSize;
  children: React.ReactNode;
  className?: string;
  /** Impide cerrar con clic en el fondo o con Escape (p. ej. mientras se guarda). */
  disableDismiss?: boolean;
}

/** Ventana modal accesible (reemplaza a Dialog de MUI). */
export function Dialog({ open, onClose, size = "sm", children, className, disableDismiss }: DialogProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dismissRef = useRef(disableDismiss);
  dismissRef.current = disableDismiss;

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const id = Symbol("dialog");
    openDialogs.push(id);
    document.body.style.overflow = "hidden";

    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>("[autofocus], [data-autofocus]") ?? panel;
    first?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== id) return;
      if (e.key === "Escape" && !dismissRef.current) {
        e.stopPropagation();
        onCloseRef.current();
      }
      if (e.key === "Tab" && panel) {
        const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (items.length === 0) return;
        const firstEl = items[0];
        const lastEl = items[items.length - 1];
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      openDialogs.splice(openDialogs.indexOf(id), 1);
      if (openDialogs.length === 0) document.body.style.overflow = "";
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <DialogContext.Provider value={{ titleId, onClose }}>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
        <div
          className="absolute inset-0 bg-tinta/20 animate-fade-in"
          aria-hidden="true"
          onClick={() => !disableDismiss && onClose()}
        />
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={cn(
            "relative flex max-h-[calc(100vh-2rem)] w-full flex-col overflow-hidden rounded-sm border border-linea bg-hoja text-tinta outline-none animate-scale-in",
            "shadow-[0_24px_48px_-24px_rgb(0_0_0/0.35)]",
            sizeClasses[size],
            className,
          )}
        >
          {children}
        </div>
      </div>
    </DialogContext.Provider>,
    document.body,
  );
}

interface DialogTitleProps {
  children: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  /** Contenido a la derecha del título (p. ej. un botón). */
  actions?: React.ReactNode;
  /** Muestra el botón de cerrar (×). */
  showClose?: boolean;
  className?: string;
}

export function DialogTitle({ children, description, icon, actions, showClose, className }: DialogTitleProps) {
  const { titleId, onClose } = useContext(DialogContext);
  return (
    <div className={cn("flex items-start gap-3 border-b border-linea px-6 py-4", className)}>
      {icon ? <div className="mt-1 shrink-0 text-tinta-3 [&_svg]:h-5 [&_svg]:w-5">{icon}</div> : null}
      <div className="min-w-0 flex-1">
        <h2 id={titleId} className="text-xl font-normal leading-snug tracking-[-0.015em] text-tinta">
          {children}
        </h2>
        {description ? <p className="mt-0.5 text-sm text-tinta-3">{description}</p> : null}
      </div>
      {actions}
      {showClose && onClose ? (
        <button
          type="button"
          onClick={onClose}
          className="-mr-1 mt-1 text-sm text-tinta-2 underline decoration-linea underline-offset-4 transition-colors hover:text-tinta hover:decoration-acento"
        >
          Cerrar
        </button>
      ) : null}
    </div>
  );
}

export function DialogContent({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex-1 overflow-y-auto px-6 py-5", className)}>{children}</div>;
}

export function DialogActions({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-end gap-3 border-t border-linea px-6 py-4",
        className,
      )}
    >
      {children}
    </div>
  );
}
