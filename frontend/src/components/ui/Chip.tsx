import React from "react";
import { cn } from "./cn";

export type ChipColor = "default" | "primary" | "secondary" | "success" | "warning" | "error" | "info";
type ChipVariant = "soft" | "outlined" | "solid";

/*
 * Estilo "Libro": el estado se dice con texto, no con píldoras de colores. El Chip queda como una
 * etiqueta pequeña de borde fino: en tinta para todo lo neutro o resuelto y en ladrillo solo para
 * advertencias y errores. Se conservan los nombres de color para no cambiar la API.
 */
const tone: Record<ChipColor, "neutral" | "signal"> = {
  default: "neutral",
  primary: "neutral",
  secondary: "neutral",
  success: "neutral",
  info: "neutral",
  warning: "signal",
  error: "signal",
};

const styles: Record<"neutral" | "signal", Record<ChipVariant, string>> = {
  neutral: {
    soft: "border-linea text-tinta-2",
    outlined: "border-linea text-tinta-2",
    solid: "border-tinta bg-tinta text-papel",
  },
  signal: {
    soft: "border-ladrillo/40 text-ladrillo",
    outlined: "border-ladrillo/40 text-ladrillo",
    solid: "border-ladrillo bg-ladrillo text-papel",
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
        "inline-flex items-center gap-1 whitespace-nowrap rounded-sm border font-normal leading-none",
        size === "sm" ? "px-1.5 py-1 text-[11px] [&_svg]:h-3.5 [&_svg]:w-3.5" : "px-2 py-1.5 text-xs [&_svg]:h-4 [&_svg]:w-4",
        styles[tone[color]][variant],
        className,
      )}
    >
      {icon}
      {label ?? children}
    </span>
  );
}
