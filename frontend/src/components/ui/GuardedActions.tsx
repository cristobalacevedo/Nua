import React from "react";
import { cn } from "./cn";

/**
 * Acciones de escritura (crear, registrar) con la razón a la vista cuando no se pueden usar: la cuenta
 * de la corredora está en solo lectura o el rol es Invitado (anexos/mockup/consola/app-avisos.html).
 * Los botones van deshabilitados por quien los pasa; aquí solo se agrega la razón debajo, no en un
 * tooltip, para que se lea sin pasar el mouse.
 */
export function GuardedActions({
  reason,
  children,
  className,
}: {
  reason: string | null;
  children: React.ReactNode;
  className?: string;
}) {
  if (!reason) return <>{children}</>;
  return (
    <div className={cn("flex flex-col items-start gap-1.5 sm:items-end", className)}>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
      <p className="max-w-[32ch] text-xs text-tinta-3 sm:text-right">{reason}</p>
    </div>
  );
}
