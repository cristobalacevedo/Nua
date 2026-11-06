import React from "react";
import { cn } from "./cn";

export type ChipColor = "default" | "primary" | "secondary" | "success" | "warning" | "error" | "info";
type ChipVariant = "soft" | "outlined" | "solid";

const styles: Record<ChipColor, Record<ChipVariant, string>> = {
  default: {
    soft: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
    outlined: "border-slate-300 text-slate-600 dark:border-slate-600 dark:text-slate-300",
    solid: "bg-slate-600 text-white",
  },
  primary: {
    soft: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
    outlined: "border-blue-300 text-blue-700 dark:border-blue-500/50 dark:text-blue-300",
    solid: "bg-blue-600 text-white",
  },
  secondary: {
    soft: "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
    outlined: "border-indigo-300 text-indigo-700 dark:border-indigo-500/50 dark:text-indigo-300",
    solid: "bg-indigo-500 text-white",
  },
  success: {
    soft: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
    outlined: "border-emerald-300 text-emerald-700 dark:border-emerald-500/50 dark:text-emerald-300",
    solid: "bg-emerald-600 text-white",
  },
  warning: {
    soft: "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
    outlined: "border-amber-300 text-amber-800 dark:border-amber-500/50 dark:text-amber-300",
    solid: "bg-amber-500 text-white",
  },
  error: {
    soft: "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300",
    outlined: "border-red-300 text-red-700 dark:border-red-500/50 dark:text-red-300",
    solid: "bg-red-600 text-white",
  },
  info: {
    soft: "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
    outlined: "border-sky-300 text-sky-700 dark:border-sky-500/50 dark:text-sky-300",
    solid: "bg-sky-600 text-white",
  },
};

export interface ChipProps {
  label?: React.ReactNode;
  children?: React.ReactNode;
  color?: ChipColor;
  variant?: ChipVariant;
  size?: "sm" | "md";
  icon?: React.ReactNode;
  className?: string;
  title?: string;
}

/** Etiqueta compacta de estado (reemplaza a Chip de MUI). */
export function Chip({ label, children, color = "default", variant = "soft", size = "sm", icon, className, title }: ChipProps) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full font-semibold leading-none",
        variant === "outlined" ? "border bg-transparent" : "border border-transparent",
        size === "sm" ? "px-2.5 py-1 text-[11px] [&_svg]:h-3.5 [&_svg]:w-3.5" : "px-3 py-1.5 text-xs [&_svg]:h-4 [&_svg]:w-4",
        styles[color][variant],
        className,
      )}
    >
      {icon}
      {label ?? children}
    </span>
  );
}
