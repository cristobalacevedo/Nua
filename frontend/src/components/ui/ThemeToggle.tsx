import React from "react";
import { useAppTheme } from "../../theme/AppThemeProvider";
import { focusRing } from "./Button";
import { cn } from "./cn";
import { DarkModeRoundedIcon, LightModeRoundedIcon } from "./icons";

const tones = {
  // Sobre el papel (cabecera de la app, ingreso y activación).
  default: "text-tinta-2 hover:bg-tinta/[0.05] hover:text-tinta",
  // Sobre la cabecera invertida de la consola (fondo de tinta).
  inverted: "text-papel/80 hover:bg-papel/10 hover:text-papel",
};

/**
 * Cambio de tema claro / oscuro con un ícono (reemplaza a los botones de texto "Claro" y "Oscuro",
 * 2026-11-25). Muestra adónde lleva: la luna en el tema claro y el sol en el oscuro. El nombre
 * accesible y el título dicen la acción ("Cambiar a tema oscuro"). Con el dedo, `tactil-sobre`
 * amplía el área de toque sin mover la cabecera.
 */
export function ThemeToggle({ tone = "default", className }: { tone?: keyof typeof tones; className?: string }) {
  const { mode, toggleTheme } = useAppTheme();
  const dark = mode === "dark";
  const label = dark ? "Cambiar a tema claro" : "Cambiar a tema oscuro";
  const Icon = dark ? LightModeRoundedIcon : DarkModeRoundedIcon;
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={cn(
        "tactil-sobre inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm transition-colors",
        focusRing,
        tones[tone],
        className,
      )}
    >
      <Icon className="h-[18px] w-[18px]" />
    </button>
  );
}
