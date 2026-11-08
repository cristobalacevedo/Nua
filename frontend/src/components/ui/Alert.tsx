import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";

export type Severity = "success" | "error" | "warning" | "info";
type AlertVariant = "soft" | "filled" | "outlined";

/*
 * Estilo "Libro": un aviso es una nota con raya a la izquierda, sin caja ni color de fondo.
 * Error y advertencia van en ladrillo (requieren atención); éxito e información, en tinta.
 * "filled" es la versión sobre fondo oscuro, la que usan los avisos flotantes (Snackbar).
 */
const tone: Record<Severity, "signal" | "neutral"> = {
  error: "signal",
  warning: "signal",
  success: "neutral",
  info: "neutral",
};

const styles: Record<"signal" | "neutral", Record<AlertVariant, string>> = {
  signal: {
    soft: "border-l-2 border-ladrillo pl-3 text-ladrillo",
    outlined: "border-l-2 border-ladrillo pl-3 text-ladrillo",
    filled: "rounded-sm bg-ladrillo px-4 py-2.5 text-papel",
  },
  neutral: {
    soft: "border-l-2 border-linea pl-3 text-tinta-2",
    outlined: "border-l-2 border-linea pl-3 text-tinta-2",
    filled: "rounded-sm bg-tinta px-4 py-2.5 text-papel",
  },
};

export interface AlertProps {
  severity?: Severity;
  variant?: AlertVariant;
  title?: React.ReactNode;
  /** Ícono opcional. El Libro no usa íconos decorativos, así que por defecto no hay. */
  icon?: React.ReactNode | false;
  onClose?: () => void;
  /** Acción a la derecha (p. ej. un botón). */
  action?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}

/** Aviso en línea: nota con raya a la izquierda (reemplaza a Alert de MUI). */
export function Alert({ severity = "info", variant = "soft", title, icon, onClose, action, className, children }: AlertProps) {
  return (
    <div role="alert" className={cn("flex items-start gap-3 text-sm", styles[tone[severity]][variant], className)}>
      {icon ? <span className="mt-px shrink-0 [&_svg]:h-[18px] [&_svg]:w-[18px]">{icon}</span> : null}
      <div className="min-w-0 flex-1 leading-relaxed">
        {title ? <p className="font-medium">{title}</p> : null}
        {children ? <div className={cn(title ? "mt-0.5" : "")}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0 self-center">{action}</div> : null}
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 text-xs underline decoration-current/30 underline-offset-4 opacity-80 transition-opacity hover:opacity-100"
        >
          Cerrar
        </button>
      ) : null}
    </div>
  );
}

export interface SnackbarProps {
  open: boolean;
  onClose: () => void;
  message: React.ReactNode;
  severity?: Severity;
  /** Milisegundos antes de cerrarse solo; `null` para no cerrarse. */
  autoHideDuration?: number | null;
  position?: "top" | "bottom";
}

/** Aviso flotante breve, centrado abajo (reemplaza a Snackbar + Alert de MUI). */
export function Snackbar({ open, onClose, message, severity = "info", autoHideDuration = 4000, position = "bottom" }: SnackbarProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || autoHideDuration == null) return;
    const t = setTimeout(() => onCloseRef.current(), autoHideDuration);
    return () => clearTimeout(t);
  }, [open, autoHideDuration, message]);

  if (!open) return null;
  return createPortal(
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 z-[80] flex justify-center px-4",
        position === "top" ? "top-4" : "bottom-5",
      )}
    >
      <Alert
        severity={severity}
        variant="filled"
        onClose={onClose}
        className="pointer-events-auto w-auto max-w-md items-center shadow-[0_12px_32px_-16px_rgb(0_0_0/0.45)] animate-slide-up"
      >
        {message}
      </Alert>
    </div>,
    document.body,
  );
}
