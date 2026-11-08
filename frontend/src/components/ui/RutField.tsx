import React, { useState } from "react";
import { TextField, type TextFieldProps } from "./Field";
import { cn } from "./cn";
import { formatRUT, validateRUT } from "../../utils/RUTValidator";

interface RutFieldProps extends Omit<TextFieldProps, "value" | "onChange" | "error" | "helperText"> {
  value: string;
  onChange: (value: string) => void;
  /** Error que viene de fuera (p. ej. "Ya existe un propietario con este RUT"). Tiene prioridad. */
  error?: string;
  /** Ayuda que se muestra mientras el campo está vacío. */
  hint?: string;
}

/**
 * Campo de RUT: revisa el dígito verificador y, al salir del campo, lo deja en el formato canónico
 * "12.345.678-5" (el mismo que guarda el backend). El error de dígito se muestra después de salir
 * del campo por primera vez, para no marcar en rojo mientras la persona todavía está escribiendo.
 */
export const RutField = React.forwardRef<HTMLInputElement, RutFieldProps>(
  ({ value, onChange, onBlur, error, hint = "Se guarda con puntos y guion.", label = "RUT", className, ...props }, ref) => {
    const [touched, setTouched] = useState(false);
    const complete = value.replace(/[^0-9kK]/g, "").length >= 8;
    const valid = validateRUT(value);
    const showDigitError = !error && value !== "" && !valid && touched;

    let helper: string = hint;
    if (error) helper = error;
    else if (showDigitError) helper = "El dígito verificador no corresponde.";
    else if (valid && complete) helper = "RUT válido.";

    return (
      <TextField
        ref={ref as React.Ref<HTMLInputElement>}
        label={label}
        value={value}
        inputMode="text"
        autoComplete="off"
        spellCheck={false}
        placeholder="12.345.678-5"
        className={cn("cifra !text-sm", className)}
        error={Boolean(error) || showDigitError}
        helperText={helper}
        onChange={(e) => onChange((e.target as HTMLInputElement).value)}
        onBlur={(e) => {
          setTouched(true);
          if (value) onChange(formatRUT(value));
          onBlur?.(e as React.FocusEvent<HTMLInputElement>);
        }}
        {...props}
      />
    );
  },
);
RutField.displayName = "RutField";
