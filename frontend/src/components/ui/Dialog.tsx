import React, { createContext, useContext, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";
import { CloseRoundedIcon } from "./icons";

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

let openDialogs = 0;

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
    openDialogs += 1;
    document.body.style.overflow = "hidden";

    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>("[autofocus], [data-autofocus]") ?? panel;
    first?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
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
      openDialogs -= 1;
      if (openDialogs <= 0) document.body.style.overflow = "";
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <DialogContext.Provider value={{ titleId, onClose }}>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
        <div
          className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm animate-fade-in"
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
            "relative flex max-h-[calc(100vh-2rem)] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl outline-none animate-scale-in",
            "dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100",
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
    <div className={cn("flex items-start gap-3 border-b border-slate-100 px-6 py-4 dark:border-slate-800", className)}>
      {icon ? (
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400 [&_svg]:h-5 [&_svg]:w-5">
          {icon}
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <h2 id={titleId} className="text-base font-bold leading-snug text-slate-900 dark:text-white">
          {children}
        </h2>
        {description ? <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{description}</p> : null}
      </div>
      {actions}
      {showClose && onClose ? (
        <button
          type="button"
          aria-label="Cerrar"
          onClick={onClose}
          className="-mr-2 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <CloseRoundedIcon className="h-5 w-5" />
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
        "flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-4 dark:border-slate-800 dark:bg-slate-900/60",
        className,
      )}
    >
      {children}
    </div>
  );
}
