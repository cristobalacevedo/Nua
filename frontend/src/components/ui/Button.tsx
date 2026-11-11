import React from "react";
import { cn } from "./cn";
import { Spinner } from "./Spinner";

export type ButtonVariant = "solid" | "outline" | "ghost" | "soft";
export type ButtonColor = "primary" | "secondary" | "neutral" | "success" | "danger" | "warning";
export type ButtonSize = "sm" | "md" | "lg";

/*
 * Estilo "Libro": tinta sobre papel y un solo color de señal (ladrillo).
 * - primary, secondary, neutral y success se ven en tinta (la acción principal es negra, no azul).
 * - danger y warning usan ladrillo: solo para lo que requiere atención o no se puede deshacer.
 * Los nombres de color se conservan para no cambiar la API de las páginas existentes.
 */
const ink: Record<ButtonVariant, string> = {
  solid: "border border-tinta bg-tinta text-papel hover:bg-tinta/85",
  outline: "border border-linea text-tinta hover:border-tinta",
  ghost: "border border-transparent text-tinta-2 hover:bg-tinta/[0.05] hover:text-tinta",
  soft: "border border-transparent bg-tinta/[0.05] text-tinta hover:bg-tinta/[0.09]",
};
const signal: Record<ButtonVariant, string> = {
  solid: "border border-ladrillo bg-ladrillo text-papel hover:bg-ladrillo/90",
  outline: "border border-ladrillo/40 text-ladrillo hover:border-ladrillo",
  ghost: "border border-transparent text-ladrillo hover:bg-ladrillo/[0.06]",
  soft: "border border-transparent bg-ladrillo/[0.08] text-ladrillo hover:bg-ladrillo/[0.12]",
};

const palette: Record<ButtonColor, Record<ButtonVariant, string>> = {
  primary: ink,
  secondary: ink,
  neutral: ink,
  success: ink,
  danger: signal,
  warning: signal,
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-7 gap-1.5 rounded-sm px-2.5 text-xs [&_svg]:h-4 [&_svg]:w-4",
  md: "h-9 gap-2 rounded-sm px-4 text-sm [&_svg]:h-[18px] [&_svg]:w-[18px]",
  lg: "h-11 gap-2 rounded-sm px-5 text-sm [&_svg]:h-5 [&_svg]:w-5",
};

/** Foco visible del Libro: anillo de tinta separado del papel. */
export const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento focus-visible:ring-offset-2 focus-visible:ring-offset-papel";

interface ButtonStyleOptions {
  variant?: ButtonVariant;
  color?: ButtonColor;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
}

/**
 * Clases de botón, para aplicarlas también a `<Link>` u otros elementos. `nua-btn` marca que ya
 * tiene alto propio: el área táctil de `tactil-hijos` (index.css) no lo agranda.
 */
export function buttonClasses({ variant = "solid", color = "primary", size = "md", fullWidth, className }: ButtonStyleOptions = {}) {
  return cn(
    "nua-btn inline-flex select-none items-center justify-center whitespace-nowrap font-medium no-underline transition-colors",
    focusRing,
    "disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45",
    palette[color][variant],
    sizes[size],
    fullWidth && "w-full",
    className,
  );
}

export interface ButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "color">, ButtonStyleOptions {
  loading?: boolean;
  startIcon?: React.ReactNode;
  endIcon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant, color, size, fullWidth, className, loading, startIcon, endIcon, disabled, children, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, color, size, fullWidth, className })}
      {...props}
    >
      {loading ? <Spinner label={null} className="h-4 w-4" /> : startIcon}
      {children}
      {!loading && endIcon}
    </button>
  ),
);
Button.displayName = "Button";

export interface IconButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "color"> {
  /** Nombre accesible del botón (obligatorio: el botón solo muestra un ícono). */
  label: string;
  color?: ButtonColor;
  variant?: ButtonVariant;
  size?: "sm" | "md";
}

const iconSizes = {
  sm: "h-7 w-7 rounded-sm [&_svg]:h-[18px] [&_svg]:w-[18px]",
  md: "h-9 w-9 rounded-sm [&_svg]:h-5 [&_svg]:w-5",
};

/** Clases de botón de ícono, para aplicarlas también a `<Link>`. */
export function iconButtonClasses({
  color = "neutral",
  variant = "ghost",
  size = "md",
  className,
}: { color?: ButtonColor; variant?: ButtonVariant; size?: "sm" | "md"; className?: string } = {}) {
  return cn(
    "nua-btn inline-flex shrink-0 items-center justify-center transition-colors",
    focusRing,
    "disabled:pointer-events-none disabled:opacity-40",
    palette[color][variant],
    iconSizes[size],
    className,
  );
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, color = "neutral", variant = "ghost", size = "md", className, type = "button", title, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={title ?? label}
      className={iconButtonClasses({ color, variant, size, className })}
      {...props}
    />
  ),
);
IconButton.displayName = "IconButton";
