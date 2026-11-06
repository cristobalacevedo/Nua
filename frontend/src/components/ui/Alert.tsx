import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";
import { CheckCircleOutlineIcon, CloseRoundedIcon, ErrorOutlineIcon, InfoOutlinedIcon, WarningAmberIcon } from "./icons";

export type Severity = "success" | "error" | "warning" | "info";
type AlertVariant = "soft" | "filled" | "outlined";

const styles: Record<Severity, Record<AlertVariant, string>> = {
  success: {
    soft: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300",
    outlined: "border-emerald-300 bg-transparent text-emerald-800 dark:border-emerald-500/40 dark:text-emerald-300",
    filled: "border-transparent bg-emerald-600 text-white",
  },
  error: {
    soft: "border-red-200 bg-red-50 text-red-800 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300",
    outlined: "border-red-300 bg-transparent text-red-800 dark:border-red-500/40 dark:text-red-300",
    filled: "border-transparent bg-red-600 text-white",
  },
  warning: {
    soft: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300",
    outlined: "border-amber-300 bg-transparent text-amber-900 dark:border-amber-500/40 dark:text-amber-300",
    filled: "border-transparent bg-amber-500 text-white",
  },
  info: {
    soft: "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-300",
    outlined: "border-blue-300 bg-transparent text-blue-800 dark:border-blue-500/40 dark:text-blue-300",
    filled: "border-transparent bg-blue-600 text-white",
  },
};

const icons: Record<Severity, React.ComponentType<{ className?: string }>> = {
  success: CheckCircleOutlineIcon,
  error: ErrorOutlineIcon,
  warning: WarningAmberIcon,
  info: InfoOutlinedIcon,
};

export interface AlertProps {
  severity?: Severity;
  variant?: AlertVariant;
  title?: React.ReactNode;
  /** Ícono propio, o `false` para ocultarlo. */
  icon?: React.ReactNode | false;
  onClose?: () => void;
  /** Acción a la derecha (p. ej. un botón). */
  action?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}

/** Mensaje destacado (reemplaza a Alert de MUI). */
export function Alert({ severity = "info", variant = "soft", title, icon, onClose, action, className, children }: AlertProps) {
  const Icon = icons[severity];
  return (
    <div role="alert" className={cn("flex items-start gap-3 rounded-xl border px-4 py-3 text-sm", styles[severity][variant], className)}>
      {icon === false ? null : (
        <span className="mt-px shrink-0 [&_svg]:h-5 [&_svg]:w-5">{icon ?? <Icon />}</span>
      )}
      <div className="min-w-0 flex-1 leading-relaxed">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn(title ? "mt-0.5 opacity-90" : "")}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0 self-center">{action}</div> : null}
      {onClose ? (
        <button
          type="button"
          aria-label="Cerrar aviso"
          onClick={onClose}
          className="-mr-1 shrink-0 rounded-md p-0.5 opacity-70 transition-opacity hover:opacity-100"
        >
          <CloseRoundedIcon className="h-4 w-4" />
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

/** Notificación flotante temporal (reemplaza a Snackbar + Alert de MUI). */
export function Snackbar({ open, onClose, message, severity = "info", autoHideDuration = 4000, position = "top" }: SnackbarProps) {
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
        position === "top" ? "top-4" : "bottom-4",
      )}
    >
      <Alert
        severity={severity}
        variant="filled"
        onClose={onClose}
        className="pointer-events-auto w-full max-w-md shadow-xl shadow-slate-900/20 animate-slide-down"
      >
        {message}
      </Alert>
    </div>,
    document.body,
  );
}
