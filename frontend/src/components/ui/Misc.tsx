import React, { useId } from "react";
import { cn } from "./cn";
import { CheckRoundedIcon, ChevronLeftRoundedIcon, ChevronRightRoundedIcon } from "./icons";

/* ------------------------------------------------------------------ */
/* Card / Divider                                                       */
/* ------------------------------------------------------------------ */

export const cardClasses =
  "rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] dark:border-slate-800 dark:bg-slate-900 dark:shadow-none";

/** Contenedor con borde y fondo (reemplaza a Paper/Card). */
export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn(cardClasses, className)} {...props}>
      {children}
    </div>
  );
}

export function Divider({ className, label }: { className?: string; label?: React.ReactNode }) {
  if (label) {
    return (
      <div className={cn("flex items-center gap-3 text-xs font-medium text-slate-400 dark:text-slate-500", className)} role="separator">
        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
        {label}
        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }
  return <hr className={cn("border-0 border-t border-slate-200 dark:border-slate-800", className)} />;
}

/* ------------------------------------------------------------------ */
/* Encabezados de página y sección                                      */
/* ------------------------------------------------------------------ */

interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Elemento a la izquierda del título (p. ej. botón de volver). */
  leading?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, subtitle, leading, actions, className }: PageHeaderProps) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-center justify-between gap-4", className)}>
      <div className="flex min-w-0 items-center gap-3">
        {leading}
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{title}</h1>
          {subtitle ? <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function SectionTitle({ children, icon, className }: { children: React.ReactNode; icon?: React.ReactNode; className?: string }) {
  return (
    <h3 className={cn("flex items-center gap-2 text-sm font-bold text-blue-700 dark:text-blue-400 [&_svg]:h-5 [&_svg]:w-5", className)}>
      {icon}
      {children}
    </h3>
  );
}

/* ------------------------------------------------------------------ */
/* Skeleton                                                             */
/* ------------------------------------------------------------------ */

interface SkeletonProps {
  variant?: "text" | "rect" | "rounded" | "circular";
  width?: number | string;
  height?: number | string;
  className?: string;
}

export function Skeleton({ variant = "text", width, height, className }: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      style={{ width, height }}
      className={cn(
        "block animate-pulse bg-slate-200 dark:bg-slate-700/60",
        variant === "text" && "h-4 rounded",
        variant === "rounded" && "rounded-lg",
        variant === "circular" && "rounded-full",
        className,
      )}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Tabla                                                                */
/* ------------------------------------------------------------------ */

type Align = "left" | "center" | "right";
const alignClass = (a: Align = "left") => (a === "center" ? "text-center" : a === "right" ? "text-right" : "text-left");

export function TableContainer({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn(cardClasses, "overflow-hidden", className)}>{children}</div>;
}

export function Table({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className={cn("w-full border-collapse text-sm", className)}>{children}</table>
    </div>
  );
}

export function THead({ children }: { children: React.ReactNode }) {
  return (
    <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
      {children}
    </thead>
  );
}

export function TBody({ children }: { children: React.ReactNode }) {
  return <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{children}</tbody>;
}

export function TR({ className, children, hover = true, ...props }: React.HTMLAttributes<HTMLTableRowElement> & { hover?: boolean }) {
  return (
    <tr className={cn(hover && "transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40", className)} {...props}>
      {children}
    </tr>
  );
}

export function TH({ align, className, children, ...props }: React.ThHTMLAttributes<HTMLTableCellElement> & { align?: Align }) {
  return (
    <th scope="col" className={cn("whitespace-nowrap px-4 py-3 font-semibold", alignClass(align), className)} {...props}>
      {children}
    </th>
  );
}

export function TD({ align, className, children, ...props }: React.TdHTMLAttributes<HTMLTableCellElement> & { align?: Align }) {
  return (
    <td className={cn("px-4 py-3 align-middle text-slate-700 dark:text-slate-300", alignClass(align), className)} {...props}>
      {children}
    </td>
  );
}

export function TableEmptyRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
        {children}
      </td>
    </tr>
  );
}

/* ------------------------------------------------------------------ */
/* Paginación                                                           */
/* ------------------------------------------------------------------ */

interface PaginationProps {
  /** Página actual, base 0. */
  page: number;
  count: number;
  rowsPerPage: number;
  onPageChange: (page: number) => void;
  className?: string;
}

/** Paginación de tabla (reemplaza a TablePagination). */
export function Pagination({ page, count, rowsPerPage, onPageChange, className }: PaginationProps) {
  const from = count === 0 ? 0 : page * rowsPerPage + 1;
  const to = Math.min(count, (page + 1) * rowsPerPage);
  const lastPage = Math.max(0, Math.ceil(count / rowsPerPage) - 1);
  const btn =
    "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800";
  return (
    <div className={cn("flex items-center justify-end gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400", className)}>
      <span>
        {from}–{to} de {count}
      </span>
      <div className="flex items-center gap-1.5">
        <button type="button" className={btn} aria-label="Página anterior" disabled={page <= 0} onClick={() => onPageChange(page - 1)}>
          <ChevronLeftRoundedIcon className="h-5 w-5" />
        </button>
        <button type="button" className={btn} aria-label="Página siguiente" disabled={page >= lastPage} onClick={() => onPageChange(page + 1)}>
          <ChevronRightRoundedIcon className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Stepper                                                              */
/* ------------------------------------------------------------------ */

export function Stepper({ steps, activeStep, className }: { steps: string[]; activeStep: number; className?: string }) {
  return (
    <ol className={cn("m-0 flex list-none items-center gap-2 p-0", className)}>
      {steps.map((label, i) => {
        const done = i < activeStep;
        const current = i === activeStep;
        return (
          <li key={label} className={cn("flex items-center gap-2", i < steps.length - 1 && "flex-1")} aria-current={current ? "step" : undefined}>
            <span
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors",
                done && "bg-blue-600 text-white dark:bg-blue-500",
                current && "bg-blue-600 text-white ring-4 ring-blue-500/20 dark:bg-blue-500",
                !done && !current && "bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
              )}
            >
              {done ? <CheckRoundedIcon className="h-4 w-4" /> : i + 1}
            </span>
            <span
              className={cn(
                "hidden whitespace-nowrap text-xs font-semibold sm:inline",
                current ? "text-slate-900 dark:text-white" : done ? "text-slate-700 dark:text-slate-300" : "text-slate-400 dark:text-slate-500",
              )}
            >
              {label}
            </span>
            {i < steps.length - 1 ? (
              <span className={cn("mx-1 h-0.5 min-w-4 flex-1 rounded-full", done ? "bg-blue-600 dark:bg-blue-500" : "bg-slate-200 dark:bg-slate-800")} />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/* ------------------------------------------------------------------ */
/* Tabs                                                                 */
/* ------------------------------------------------------------------ */

export interface TabItem<V extends string | number> {
  value: V;
  label: React.ReactNode;
  icon?: React.ReactNode;
}

interface TabsProps<V extends string | number> {
  value: V;
  onChange: (value: V) => void;
  items: TabItem<V>[];
  className?: string;
  /** Prefijo para enlazar cada pestaña con su panel (`${idPrefix}-panel-${value}`). */
  idPrefix?: string;
  orientation?: "horizontal" | "vertical";
}

export function Tabs<V extends string | number>({ value, onChange, items, className, idPrefix, orientation = "horizontal" }: TabsProps<V>) {
  const autoId = useId();
  const prefix = idPrefix ?? autoId;
  const vertical = orientation === "vertical";
  const move = (e: React.KeyboardEvent, index: number) => {
    const [prev, next] = vertical ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
    const delta = e.key === next ? 1 : e.key === prev ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const target = items[(index + delta + items.length) % items.length];
    onChange(target.value);
    document.getElementById(`${prefix}-tab-${target.value}`)?.focus();
  };
  return (
    <div
      role="tablist"
      aria-orientation={orientation}
      className={cn(
        vertical ? "flex flex-col gap-1 p-2" : "flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800",
        className,
      )}
    >
      {items.map((item, i) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            id={`${prefix}-tab-${item.value}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${prefix}-panel-${item.value}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.value)}
            onKeyDown={(e) => move(e, i)}
            className={cn(
              "inline-flex items-center gap-2 whitespace-nowrap text-sm font-semibold transition-colors [&_svg]:h-[18px] [&_svg]:w-[18px]",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50",
              vertical
                ? cn(
                    "w-full rounded-xl px-3 py-2.5 text-left",
                    selected
                      ? "bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white",
                  )
                : cn(
                    "-mb-px border-b-2 px-4 py-3",
                    selected
                      ? "border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400"
                      : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200",
                  ),
            )}
          >
            {item.icon}
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tooltip                                                              */
/* ------------------------------------------------------------------ */

const placements = {
  top: "bottom-full left-1/2 mb-2 -translate-x-1/2",
  bottom: "top-full left-1/2 mt-2 -translate-x-1/2",
  "bottom-end": "top-full right-0 mt-2",
  left: "right-full top-1/2 mr-2 -translate-y-1/2",
  right: "left-full top-1/2 ml-2 -translate-y-1/2",
};

interface TooltipProps {
  title: React.ReactNode;
  children: React.ReactElement;
  placement?: keyof typeof placements;
  className?: string;
}

/** Ayuda emergente al pasar el cursor o enfocar (reemplaza a Tooltip de MUI). */
export function Tooltip({ title, children, placement = "top", className }: TooltipProps) {
  const id = useId();
  if (!title) return children;
  const child = React.cloneElement(children as React.ReactElement<Record<string, unknown>>, {
    "aria-describedby": id,
  });
  return (
    <span className={cn("group/tooltip relative inline-flex", className)}>
      {child}
      <span
        id={id}
        role="tooltip"
        className={cn(
          "pointer-events-none absolute z-[60] w-max max-w-[260px] rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium leading-snug text-white opacity-0 shadow-lg transition-opacity duration-150",
          // Solo con hover o foco de teclado: tras un clic no queda pegado.
          "group-hover/tooltip:opacity-100 group-has-[:focus-visible]/tooltip:opacity-100 dark:bg-slate-700",
          placements[placement],
        )}
      >
        {title}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Progreso y deslizador                                                */
/* ------------------------------------------------------------------ */

export function LinearProgress({ value, className, barClassName }: { value?: number; className?: string; barClassName?: string }) {
  const indeterminate = value === undefined;
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : Math.round(value)}
      className={cn("relative h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800", className)}
    >
      <div
        className={cn(
          "h-full rounded-full bg-blue-600 transition-[width] duration-500 dark:bg-blue-500",
          indeterminate && "absolute w-1/3 animate-indeterminate",
          barClassName,
        )}
        style={indeterminate ? undefined : { width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

interface SliderProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label?: React.ReactNode;
  /** Texto que se muestra junto a la etiqueta con el valor actual. */
  valueLabel?: React.ReactNode;
  marks?: { value: number; label: React.ReactNode }[];
  disabled?: boolean;
  className?: string;
  color?: "primary" | "danger";
}

export function Slider({ value, onChange, min = 0, max = 100, step = 1, label, valueLabel, marks, disabled, className, color = "primary" }: SliderProps) {
  const id = useId();
  const pct = ((value - min) / (max - min || 1)) * 100;
  const fill = color === "danger" ? "#dc2626" : "#2563eb";
  return (
    <div className={cn("w-full", className)}>
      {label || valueLabel ? (
        <div className="mb-2 flex items-center justify-between gap-2">
          {label ? (
            <label htmlFor={id} className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {label}
            </label>
          ) : (
            <span />
          )}
          {valueLabel ? (
            <span className={cn("text-xs font-bold", color === "danger" ? "text-red-600 dark:text-red-400" : "text-blue-600 dark:text-blue-400")}>
              {valueLabel}
            </span>
          ) : null}
        </div>
      ) : null}
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ backgroundSize: `${pct}% 100%`, backgroundImage: `linear-gradient(${fill}, ${fill})` }}
        className={cn("nua-range w-full", color === "danger" && "nua-range-danger")}
      />
      {marks?.length ? (
        <div className="mt-1 flex justify-between text-[10px] font-medium text-slate-400 dark:text-slate-500">
          {marks.map((m) => (
            <span key={m.value}>{m.label}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
