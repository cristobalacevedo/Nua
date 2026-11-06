import React, { useId } from "react";
import { cn } from "./cn";

type NativeCheckboxProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "size">;

export interface CheckboxProps extends NativeCheckboxProps {
  label?: React.ReactNode;
  description?: React.ReactNode;
  /** Clases del contenedor `<label>`. */
  containerClassName?: string;
}

/** Casilla de verificación con etiqueta (reemplaza a FormControlLabel + Checkbox). */
export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ label, description, containerClassName, className, id, disabled, ...props }, ref) => {
    const autoId = useId();
    const inputId = id ?? autoId;
    return (
      <label
        htmlFor={inputId}
        className={cn(
          "inline-flex select-none items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200",
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
          containerClassName,
        )}
      >
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          disabled={disabled}
          className={cn(
            "mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-blue-600 dark:accent-blue-500",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40",
            className,
          )}
          {...props}
        />
        {label || description ? (
          <span className="leading-snug">
            {label}
            {description ? <span className="block text-xs text-slate-500 dark:text-slate-400">{description}</span> : null}
          </span>
        ) : null}
      </label>
    );
  },
);
Checkbox.displayName = "Checkbox";

export interface SwitchProps extends NativeCheckboxProps {
  label?: React.ReactNode;
  description?: React.ReactNode;
  containerClassName?: string;
  /** Muestra la etiqueta antes del interruptor. */
  labelFirst?: boolean;
  /** Color de la pista cuando está activo. */
  color?: "primary" | "danger";
}

/** Interruptor on/off accesible (`role="switch"`). */
export const Switch = React.forwardRef<HTMLInputElement, SwitchProps>(
  ({ label, description, containerClassName, className, id, disabled, labelFirst, color = "primary", ...props }, ref) => {
    const autoId = useId();
    const inputId = id ?? autoId;
    const text =
      label || description ? (
        <span className="leading-snug">
          {label ? <span className="text-sm font-medium text-slate-800 dark:text-slate-100">{label}</span> : null}
          {description ? <span className="block text-xs text-slate-500 dark:text-slate-400">{description}</span> : null}
        </span>
      ) : null;
    return (
      <label
        htmlFor={inputId}
        className={cn(
          "inline-flex select-none items-center gap-3",
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
          labelFirst && "flex-row-reverse justify-end",
          containerClassName,
        )}
      >
        <span className="relative inline-flex h-6 w-11 shrink-0">
          <input ref={ref} id={inputId} type="checkbox" role="switch" disabled={disabled} className={cn("peer sr-only", className)} {...props} />
          <span
            className={cn(
              "absolute inset-0 rounded-full bg-slate-300 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500/50 peer-focus-visible:ring-offset-2 dark:bg-slate-700",
              color === "danger" ? "peer-checked:bg-red-600 dark:peer-checked:bg-red-500" : "peer-checked:bg-blue-600 dark:peer-checked:bg-blue-500",
            )}
          />
          <span className="pointer-events-none absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-5" />
        </span>
        {text}
      </label>
    );
  },
);
Switch.displayName = "Switch";
