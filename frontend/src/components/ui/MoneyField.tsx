import React, { useEffect, useState } from "react";
import { TextField, type TextFieldProps } from "./Field";
import { cn } from "./cn";
import { formatMoney, formatUF, parseUF } from "../../utils/formatters";

interface MoneyFieldProps extends Omit<TextFieldProps, "value" | "onChange" | "type"> {
  /** Monto en CLP, o null si el campo está vacío. */
  value: number | null;
  onChange: (value: number | null) => void;
}

const digits = (text: string) => text.replace(/\D/g, "");

/**
 * Campo de monto en pesos: mientras se escribe acepta solo dígitos (y tolera puntos o "$"), y al
 * salir del campo muestra el monto con formato ("$450.000"). Entrega siempre un número entero.
 */
export const MoneyField = React.forwardRef<HTMLInputElement, MoneyFieldProps>(
  ({ value, onChange, onBlur, onFocus, className, placeholder = "$0", ...props }, ref) => {
    const [focused, setFocused] = useState(false);
    const [text, setText] = useState(value ? formatMoney(value) : "");

    // Si el valor cambia desde fuera (p. ej. al cargar un formulario), se refleja cuando no se está escribiendo.
    useEffect(() => {
      if (!focused) setText(value ? formatMoney(value) : "");
    }, [value, focused]);

    return (
      <TextField
        ref={ref as React.Ref<HTMLInputElement>}
        inputMode="numeric"
        value={text}
        placeholder={placeholder}
        className={cn("cifra !text-sm", className)}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e as React.FocusEvent<HTMLInputElement>);
        }}
        onChange={(e) => {
          const raw = (e.target as HTMLInputElement).value;
          setText(raw);
          const n = digits(raw);
          onChange(n ? Number(n) : null);
        }}
        onBlur={(e) => {
          setFocused(false);
          setText(value ? formatMoney(value) : "");
          onBlur?.(e as React.FocusEvent<HTMLInputElement>);
        }}
        {...props}
      />
    );
  },
);
MoneyField.displayName = "MoneyField";

/**
 * Campo de monto en UF: acepta coma o punto decimal y hasta dos decimales, y separa los miles mientras se
 * escribe ("1.234,56"). Entrega un número.
 */
export const UfField = React.forwardRef<HTMLInputElement, MoneyFieldProps>(
  ({ value, onChange, onBlur, onFocus, className, placeholder = "0,00", ...props }, ref) => {
    const [focused, setFocused] = useState(false);
    const [text, setText] = useState(formatUF(value));

    useEffect(() => {
      if (!focused) setText(formatUF(value));
    }, [value, focused]);

    return (
      <TextField
        ref={ref as React.Ref<HTMLInputElement>}
        inputMode="decimal"
        value={text}
        placeholder={placeholder}
        className={cn("cifra !text-sm", className)}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e as React.FocusEvent<HTMLInputElement>);
        }}
        onChange={(e) => {
          const { displayVal, num } = parseUF((e.target as HTMLInputElement).value);
          setText(displayVal);
          onChange(num || null);
        }}
        onBlur={(e) => {
          setFocused(false);
          setText(formatUF(value));
          onBlur?.(e as React.FocusEvent<HTMLInputElement>);
        }}
        {...props}
      />
    );
  },
);
UfField.displayName = "UfField";
