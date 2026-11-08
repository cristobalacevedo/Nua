import React, { useId } from "react";
import { cn } from "./cn";
import { KeyboardArrowDownRoundedIcon } from "./icons";

/* ------------------------------------------------------------------ */
/* Estilos compartidos                                                  */
/* ------------------------------------------------------------------ */

export type FieldSize = "sm" | "md";

export const labelClasses = "mb-1.5 block text-xs text-tinta-3";

/** Asterisco de obligatorio como pseudo-elemento: no altera el texto accesible de la etiqueta. */
const requiredMark = "after:ml-0.5 after:text-ladrillo after:content-['*']";

/** Campo del "Libro": borde fino sobre papel; al enfocar, el borde pasa a tinta. Sin sombras. */
export function inputClasses({ error, size = "md", className }: { error?: boolean; size?: FieldSize; className?: string } = {}) {
  return cn(
    "w-full rounded-sm border bg-papel text-tinta outline-none transition-colors",
    "placeholder:text-tinta-3/70",
    "disabled:cursor-not-allowed disabled:bg-linea-2/40 disabled:text-tinta-3",
    error
      ? "border-ladrillo focus:border-ladrillo focus:ring-1 focus:ring-ladrillo"
      : "border-linea hover:border-tinta-3 focus:border-tinta focus:ring-1 focus:ring-tinta",
    size === "sm" ? "h-9 px-3 text-sm" : "h-10 px-3 text-sm",
    className,
  );
}

interface FieldShellProps {
  id: string;
  label?: React.ReactNode;
  helperText?: React.ReactNode;
  error?: boolean;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

/** Etiqueta + control + texto de ayuda/error. */
export function FieldShell({ id, label, helperText, error, required, className, children }: FieldShellProps) {
  return (
    <div className={cn("w-full", className)}>
      {label ? (
        <label htmlFor={id} className={cn(labelClasses, required && requiredMark)}>
          {label}
        </label>
      ) : null}
      {children}
      {helperText ? (
        <p
          id={`${id}-help`}
          className={cn("mt-1 text-xs", error ? "text-ladrillo" : "text-tinta-3")}
        >
          {helperText}
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* TextField                                                            */
/* ------------------------------------------------------------------ */

type NativeInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "size">;

export interface TextFieldProps extends NativeInputProps {
  label?: React.ReactNode;
  helperText?: React.ReactNode;
  error?: boolean;
  size?: FieldSize;
  startAdornment?: React.ReactNode;
  endAdornment?: React.ReactNode;
  /** Renderiza un `<textarea>`. */
  multiline?: boolean;
  rows?: number;
  /** Clases del contenedor (etiqueta + control). `className` se aplica al control. */
  containerClassName?: string;
}

export const TextField = React.forwardRef<HTMLInputElement | HTMLTextAreaElement, TextFieldProps>(
  (
    { id, label, helperText, error, size = "md", startAdornment, endAdornment, multiline, rows = 3, containerClassName, className, required, ...props },
    ref,
  ) => {
    const autoId = useId();
    const inputId = id ?? autoId;
    const describedBy = helperText ? `${inputId}-help` : undefined;
    const a11y = {
      id: inputId,
      required,
      "aria-invalid": error || undefined,
      "aria-describedby": describedBy,
    };

    let control: React.ReactNode;
    if (multiline) {
      control = (
        <textarea
          ref={ref as React.Ref<HTMLTextAreaElement>}
          rows={rows}
          className={inputClasses({ error, size, className: cn("h-auto py-2.5 leading-relaxed", className) })}
          {...a11y}
          {...(props as React.TextareaHTMLAttributes<HTMLTextAreaElement>)}
        />
      );
    } else {
      control = (
        <div className="relative">
          {startAdornment ? (
            <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-tinta-3 [&_svg]:h-5 [&_svg]:w-5">
              {startAdornment}
            </span>
          ) : null}
          <input
            ref={ref as React.Ref<HTMLInputElement>}
            className={inputClasses({
              error,
              size,
              className: cn(!!startAdornment && "pl-10", !!endAdornment && "pr-11", className),
            })}
            {...a11y}
            {...props}
          />
          {endAdornment ? (
            <span className="absolute inset-y-0 right-0 flex items-center pr-2 text-tinta-3">
              {endAdornment}
            </span>
          ) : null}
        </div>
      );
    }

    return (
      <FieldShell id={inputId} label={label} helperText={helperText} error={error} required={required} className={containerClassName}>
        {control}
      </FieldShell>
    );
  },
);
TextField.displayName = "TextField";

/* ------------------------------------------------------------------ */
/* Select (nativo)                                                      */
/* ------------------------------------------------------------------ */

type NativeSelectProps = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "size">;

export interface SelectProps extends NativeSelectProps {
  label?: React.ReactNode;
  helperText?: React.ReactNode;
  error?: boolean;
  size?: FieldSize;
  /** Opción vacía inicial (deshabilitada si el campo es obligatorio). */
  placeholder?: string;
  containerClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ id, label, helperText, error, size = "md", placeholder, containerClassName, className, required, children, ...props }, ref) => {
    const autoId = useId();
    const selectId = id ?? autoId;
    return (
      <FieldShell id={selectId} label={label} helperText={helperText} error={error} required={required} className={containerClassName}>
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            required={required}
            aria-invalid={error || undefined}
            aria-describedby={helperText ? `${selectId}-help` : undefined}
            className={inputClasses({ error, size, className: cn("cursor-pointer appearance-none pr-10", className) })}
            {...props}
          >
            {placeholder !== undefined ? (
              <option value="" disabled={required}>
                {placeholder}
              </option>
            ) : null}
            {children}
          </select>
          <KeyboardArrowDownRoundedIcon className="pointer-events-none absolute right-2.5 top-1/2 h-5 w-5 -translate-y-1/2 text-tinta-3" />
        </div>
      </FieldShell>
    );
  },
);
Select.displayName = "Select";
