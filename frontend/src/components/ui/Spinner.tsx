import { cn } from "./cn";

interface SpinnerProps {
  className?: string;
  /** Texto para lectores de pantalla. Si es `null`, el spinner es decorativo. */
  label?: string | null;
}

/** Indicador de carga circular (reemplaza a CircularProgress). */
export function Spinner({ className, label = "Cargando" }: SpinnerProps) {
  return (
    <svg
      className={cn("animate-spin", className ?? "h-6 w-6 text-blue-600 dark:text-blue-400")}
      viewBox="0 0 24 24"
      fill="none"
      role={label ? "status" : undefined}
      aria-label={label ?? undefined}
      aria-hidden={label ? undefined : true}
    >
      <circle className="opacity-20" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
      <path className="opacity-90" fill="currentColor" d="M12 2a10 10 0 0 1 10 10h-3a7 7 0 0 0-7-7V2z" />
    </svg>
  );
}

/** Spinner centrado para estados de carga de una sección o página. */
export function LoadingBlock({ className, label = "Cargando" }: { className?: string; label?: string }) {
  return (
    <div className={cn("flex items-center justify-center p-8", className)}>
      <Spinner label={label} className="h-8 w-8 text-blue-600 dark:text-blue-400" />
    </div>
  );
}
