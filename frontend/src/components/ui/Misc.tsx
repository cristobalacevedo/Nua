import React, { useId } from "react";
import { cn } from "./cn";
import { ChevronLeftRoundedIcon, ChevronRightRoundedIcon } from "./icons";

/*
 * Piezas generales del kit con el estilo "Libro": rayas finas en vez de cajas, jerarquía con la
 * tipografía, tinta y papel. Las APIs son las mismas que antes para no tocar las páginas.
 */

/* ------------------------------------------------------------------ */
/* Card / Divider                                                       */
/* ------------------------------------------------------------------ */

/** Superficie suave para agrupar contenido. El Libro casi no usa cajas: prefiere rayas y espacio. */
export const cardClasses = "rounded-sm border border-linea bg-hoja";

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
      <div className={cn("flex items-center gap-3 text-xs text-tinta-3", className)} role="separator">
        <span className="h-px flex-1 bg-linea" />
        {label}
        <span className="h-px flex-1 bg-linea" />
      </div>
    );
  }
  return <hr className={cn("border-0 border-t border-linea", className)} />;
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

/** Encabezado compacto de página. Para el encabezado completo del Libro, usa `PageIntro`. */
export function PageHeader({ title, subtitle, leading, actions, className }: PageHeaderProps) {
  return (
    <div className={cn("mb-8 flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="flex min-w-0 items-center gap-3">
        {leading}
        <div className="min-w-0">
          <h1 className="text-3xl font-light leading-tight tracking-[-0.025em] text-tinta sm:text-4xl">{title}</h1>
          {subtitle ? <p className="mt-2 max-w-[60ch] text-sm text-tinta-2">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
    </div>
  );
}

/** Subtítulo dentro de un formulario o tarjeta. Para el título de sección con raya, usa `SectionHeader`. */
export function SectionTitle({ children, icon, className }: { children: React.ReactNode; icon?: React.ReactNode; className?: string }) {
  return (
    <h3 className={cn("flex items-center gap-2 text-sm font-medium text-tinta [&_svg]:h-[18px] [&_svg]:w-[18px] [&_svg]:text-tinta-3", className)}>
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
        "block animate-pulse bg-linea-2",
        variant === "text" && "h-4 rounded-sm",
        variant === "rounded" && "rounded-sm",
        variant === "circular" && "rounded-full",
        className,
      )}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Tabla (libro contable: sin caja, rayas finas entre filas)             */
/* ------------------------------------------------------------------ */

type Align = "left" | "center" | "right";
const alignClass = (a: Align = "left") => (a === "center" ? "text-center" : a === "right" ? "text-right" : "text-left");

/** Envoltorio de la tabla. Ya no dibuja una caja: la tabla se apoya directo en el papel. */
export function TableContainer({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("w-full", className)}>{children}</div>;
}

export function Table({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className="relative overflow-x-auto">
      <table className={cn("w-full border-collapse text-sm", className)}>{children}</table>
    </div>
  );
}

export function THead({ children }: { children: React.ReactNode }) {
  return <thead className="border-b border-linea text-xs text-tinta-3">{children}</thead>;
}

export function TBody({ children }: { children: React.ReactNode }) {
  return <tbody className="[&>tr]:border-b [&>tr]:border-linea-2">{children}</tbody>;
}

export function TR({ className, children, hover = true, ...props }: React.HTMLAttributes<HTMLTableRowElement> & { hover?: boolean }) {
  return (
    <tr className={cn(hover && "transition-colors hover:bg-tinta/[0.03]", props.onClick && "cursor-pointer", className)} {...props}>
      {children}
    </tr>
  );
}

export function TH({ align, className, children, ...props }: React.ThHTMLAttributes<HTMLTableCellElement> & { align?: Align }) {
  return (
    <th scope="col" className={cn("whitespace-nowrap py-2 pr-4 font-normal last:pr-0", alignClass(align), className)} {...props}>
      {children}
    </th>
  );
}

export function TD({ align, className, children, ...props }: React.TdHTMLAttributes<HTMLTableCellElement> & { align?: Align }) {
  return (
    <td className={cn("py-3.5 pr-4 align-top text-tinta last:pr-0", alignClass(align), className)} {...props}>
      {children}
    </td>
  );
}

export function TableEmptyRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="py-10 text-center text-sm text-tinta-3">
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
    "inline-flex h-7 w-7 items-center justify-center rounded-sm border border-linea text-tinta-2 transition-colors hover:border-tinta hover:text-tinta disabled:pointer-events-none disabled:opacity-40";
  return (
    <div className={cn("flex items-center justify-end gap-3 pt-3 text-xs text-tinta-3", className)}>
      <span>
        <span className="cifra">{from}</span>–<span className="cifra">{to}</span> de <span className="cifra">{count}</span>
      </span>
      <div className="flex items-center gap-1.5">
        <button type="button" className={btn} aria-label="Página anterior" disabled={page <= 0} onClick={() => onPageChange(page - 1)}>
          <ChevronLeftRoundedIcon className="h-4 w-4" />
        </button>
        <button type="button" className={btn} aria-label="Página siguiente" disabled={page >= lastPage} onClick={() => onPageChange(page + 1)}>
          <ChevronRightRoundedIcon className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Stepper: pasos numerados en texto, el actual subrayado                */
/* ------------------------------------------------------------------ */

export function Stepper({ steps, activeStep, className }: { steps: string[]; activeStep: number; className?: string }) {
  return (
    <ol className={cn("m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 text-sm", className)}>
      {steps.map((label, i) => {
        const done = i < activeStep;
        const current = i === activeStep;
        return (
          <li
            key={label}
            aria-current={current ? "step" : undefined}
            className={cn(
              current ? "text-tinta underline decoration-acento-vivo decoration-1 underline-offset-[6px]" : done ? "text-tinta-2" : "text-tinta-3",
            )}
          >
            <span className="cifra">{i + 1}</span> {label}
            {done ? <span className="sr-only"> (completado)</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

/* ------------------------------------------------------------------ */
/* Tabs: texto subrayado (horizontal) o raya a la izquierda (vertical)   */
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
      className={cn(vertical ? "flex flex-col gap-1" : "flex flex-wrap gap-x-5 gap-y-1 text-sm", className)}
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
              "tactil inline-flex items-center gap-2 whitespace-nowrap text-sm transition-colors [&_svg]:h-[18px] [&_svg]:w-[18px]",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento focus-visible:ring-offset-2 focus-visible:ring-offset-papel",
              vertical
                ? cn(
                    "-ml-3 w-full border-l-2 py-1 pl-3 text-left",
                    selected ? "border-acento-vivo text-tinta" : "border-transparent text-tinta-3 hover:text-tinta",
                  )
                : cn(
                    "decoration-1 underline-offset-[6px]",
                    selected ? "text-tinta underline decoration-acento-vivo" : "text-tinta-3 hover:text-tinta",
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
          "pointer-events-none absolute z-[60] w-max max-w-[260px] rounded-sm bg-tinta px-2.5 py-1.5 text-xs leading-snug text-papel opacity-0 transition-opacity duration-150",
          // Solo con hover o foco de teclado: tras un clic no queda pegado.
          "group-hover/tooltip:opacity-100 group-has-[:focus-visible]/tooltip:opacity-100",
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
      className={cn("relative h-[3px] w-full overflow-hidden bg-linea-2", className)}
    >
      <div
        className={cn(
          "h-full bg-tinta-2 transition-[width] duration-500",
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
  const fill = color === "danger" ? "rgb(var(--ladrillo))" : "rgb(var(--tinta))";
  return (
    <div className={cn("w-full", className)}>
      {label || valueLabel ? (
        <div className="mb-2 flex items-center justify-between gap-2">
          {label ? (
            <label htmlFor={id} className="text-xs text-tinta-3">
              {label}
            </label>
          ) : (
            <span />
          )}
          {valueLabel ? (
            <span className={cn("cifra text-xs", color === "danger" ? "text-ladrillo" : "text-tinta")}>{valueLabel}</span>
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
        <div className="mt-1 flex justify-between text-[11px] text-tinta-3">
          {marks.map((m) => (
            <span key={m.value}>{m.label}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
