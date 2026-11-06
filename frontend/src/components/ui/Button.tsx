import React from "react";
import { cn } from "./cn";
import { Spinner } from "./Spinner";

export type ButtonVariant = "solid" | "outline" | "ghost" | "soft";
export type ButtonColor = "primary" | "secondary" | "neutral" | "success" | "danger" | "warning";
export type ButtonSize = "sm" | "md" | "lg";

const palette: Record<ButtonColor, Record<ButtonVariant, string>> = {
  primary: {
    solid: "bg-blue-600 text-white shadow-sm shadow-blue-600/20 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400",
    outline: "border border-blue-600/60 text-blue-600 hover:bg-blue-50 dark:border-blue-400/50 dark:text-blue-400 dark:hover:bg-blue-500/10",
    ghost: "text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/10",
    soft: "bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-500/10 dark:text-blue-300 dark:hover:bg-blue-500/20",
  },
  secondary: {
    solid: "bg-indigo-500 text-white shadow-sm shadow-indigo-500/20 hover:bg-indigo-600 dark:bg-indigo-400 dark:text-slate-950 dark:hover:bg-indigo-300",
    outline: "border border-indigo-500/60 text-indigo-600 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/10",
    ghost: "text-indigo-600 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/10",
    soft: "bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20",
  },
  neutral: {
    solid: "bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200",
    outline: "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800",
    ghost: "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white",
    soft: "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700",
  },
  success: {
    solid: "bg-emerald-600 text-white shadow-sm shadow-emerald-600/20 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400",
    outline: "border border-emerald-600/60 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10",
    ghost: "text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10",
    soft: "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20",
  },
  danger: {
    solid: "bg-red-600 text-white shadow-sm shadow-red-600/20 hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-400",
    outline: "border border-red-500/60 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10",
    ghost: "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10",
    soft: "bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/20",
  },
  warning: {
    solid: "bg-amber-500 text-white shadow-sm shadow-amber-500/20 hover:bg-amber-600 dark:text-slate-950 dark:hover:bg-amber-400",
    outline: "border border-amber-500/60 text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-500/10",
    ghost: "text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-500/10",
    soft: "bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20",
  },
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-8 gap-1.5 rounded-lg px-3 text-xs [&_svg]:h-4 [&_svg]:w-4",
  md: "h-10 gap-2 rounded-xl px-4 text-sm [&_svg]:h-[18px] [&_svg]:w-[18px]",
  lg: "h-12 gap-2 rounded-xl px-6 text-sm [&_svg]:h-5 [&_svg]:w-5",
};

interface ButtonStyleOptions {
  variant?: ButtonVariant;
  color?: ButtonColor;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
}

/** Clases de botón, para aplicarlas también a `<Link>` u otros elementos. */
export function buttonClasses({ variant = "solid", color = "primary", size = "md", fullWidth, className }: ButtonStyleOptions = {}) {
  return cn(
    "inline-flex select-none items-center justify-center whitespace-nowrap font-semibold no-underline transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-900",
    "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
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
  sm: "h-8 w-8 rounded-lg [&_svg]:h-[18px] [&_svg]:w-[18px]",
  md: "h-10 w-10 rounded-xl [&_svg]:h-5 [&_svg]:w-5",
};

/** Clases de botón de ícono, para aplicarlas también a `<Link>`. */
export function iconButtonClasses({
  color = "neutral",
  variant = "ghost",
  size = "md",
  className,
}: { color?: ButtonColor; variant?: ButtonVariant; size?: "sm" | "md"; className?: string } = {}) {
  return cn(
    "inline-flex shrink-0 items-center justify-center transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50",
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
