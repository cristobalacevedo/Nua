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
          "tactil inline-flex select-none items-start gap-2.5 text-sm text-tinta",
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
            "mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded-sm accent-acento",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento focus-visible:ring-offset-2 focus-visible:ring-offset-papel",
            className,
          )}
          {...props}
        />
        {label || description ? (
          <span className="leading-snug">
            {label}
            {description ? <span className="block text-xs text-tinta-3">{description}</span> : null}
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
          {label ? <span className="text-sm font-medium text-tinta">{label}</span> : null}
          {description ? <span className="block text-xs text-tinta-3">{description}</span> : null}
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
          {/* Apagado: pista con borde fino y perilla gris. Encendido: pista en el acento (o ladrillo) y perilla papel. */}
          <span
            className={cn(
              "absolute inset-0 rounded-full border border-linea transition-colors",
              "peer-focus-visible:ring-2 peer-focus-visible:ring-acento peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-papel",
              color === "danger" ? "peer-checked:border-ladrillo peer-checked:bg-ladrillo" : "peer-checked:border-acento peer-checked:bg-acento",
            )}
          />
          <span className="pointer-events-none absolute left-1 top-1 h-4 w-4 rounded-full bg-tinta-3 transition-transform peer-checked:translate-x-5 peer-checked:bg-papel" />
        </span>
        {text}
      </label>
    );
  },
);
Switch.displayName = "Switch";
