import React, { useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";
import { FieldShell, inputClasses, type FieldSize } from "./Field";
import { useFloatingPosition } from "./floating";
import { CalendarTodayRoundedIcon, ChevronLeftRoundedIcon, ChevronRightRoundedIcon } from "./icons";
import {
  MONTHS_ES,
  addDays,
  addMonths,
  daysInMonthOf,
  formatLongDate,
  formatNumericDate,
  mondayWeekday,
  parseNumericDate,
  toLocalISODate,
} from "../../utils/dates";

const WEEKDAYS = [
  ["lu", "lunes"],
  ["ma", "martes"],
  ["mi", "miércoles"],
  ["ju", "jueves"],
  ["vi", "viernes"],
  ["sá", "sábado"],
  ["do", "domingo"],
] as const;

/** Ancho y alto del calendario: siete días de 40 px, seis semanas de 36 px, el mes, la fila de días y "Hoy". */
const CALENDAR_WIDTH = 304;
const CALENDAR_HEIGHT = 352;

const firstOfMonth = (iso: string) => `${iso.slice(0, 8)}01`;
const clampDate = (iso: string, min?: string, max?: string) => (min && iso < min ? min : max && iso > max ? max : iso);

/**
 * Da forma DD/MM/AAAA a lo que se escribe: agrega las barras solo, acepta "-", "." o espacio como
 * separador ("1-12-2026" → "1/12/2026") y convierte una fecha ISO pegada ("2026-11-15" → "15/11/2026").
 */
export function maskDateText(raw: string): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const parts = ["", "", ""];
  let i = 0;
  for (const ch of raw) {
    if (ch >= "0" && ch <= "9") {
      if (i < 2 && parts[i].length === 2) i++;
      if (parts[i].length < (i === 2 ? 4 : 2)) parts[i] += ch;
    } else if ("/-. ".includes(ch) && i < 2 && parts[i].length > 0) {
      i++;
    }
  }
  return parts.slice(0, i + 1).join("/");
}

export interface DateFieldProps {
  /** Fecha ISO "AAAA-MM-DD", o "" sin fecha. */
  value: string;
  /** Recibe la fecha ISO, o "" mientras lo escrito no es una fecha completa y válida. */
  onChange: (iso: string) => void;
  onBlur?: () => void;
  label?: React.ReactNode;
  "aria-label"?: string;
  helperText?: React.ReactNode;
  error?: boolean;
  required?: boolean;
  disabled?: boolean;
  /** Fechas ISO fuera de las que el calendario no deja elegir. */
  min?: string;
  max?: string;
  /** "Hoy" en la zona del usuario (useToday); sin él, el día del navegador. */
  today?: string;
  id?: string;
  name?: string;
  size?: FieldSize;
  /** Clases del control. */
  className?: string;
  /** Clases del contenedor (etiqueta + control). */
  containerClassName?: string;
}

/**
 * Campo de fecha del Libro: se escribe y se lee como DD/MM/AAAA y trae un calendario en español
 * con la semana desde el lunes. Reemplaza a `<input type="date">`, que Chrome muestra en el formato
 * del idioma del navegador (MM/DD/AAAA en uno en inglés) aunque la página esté en español.
 *
 * El calendario se abre al hacer clic en el campo o en el ícono (el foco queda en el campo y se puede
 * seguir escribiendo) o con ↓ desde el teclado (el foco pasa a los días: flechas, Inicio/Fin,
 * RePág/AvPág para el mes, con Mayús para el año, y Escape para volver al campo).
 */
export const DateField = React.forwardRef<HTMLInputElement, DateFieldProps>(
  (
    {
      value,
      onChange,
      onBlur,
      label,
      "aria-label": ariaLabel,
      helperText,
      error,
      required,
      disabled,
      min,
      max,
      today,
      id,
      name,
      size = "md",
      className,
      containerClassName,
    },
    ref,
  ) => {
    const autoId = useId();
    const inputId = id ?? autoId;
    const calendarId = `${inputId}-calendario`;
    const titleId = `${inputId}-mes`;
    const todayISO = today ?? toLocalISODate();

    const anchorRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const popoverRef = useRef<HTMLDivElement>(null);
    const focusGrid = useRef(false);
    useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);

    const [text, setText] = useState(() => formatNumericDate(value));
    const [blurred, setBlurred] = useState(false);
    const [open, setOpen] = useState(false);
    const [view, setView] = useState(() => firstOfMonth(value || todayISO));
    const [active, setActive] = useState(() => value || todayISO);

    // Un valor nuevo desde fuera (reset del formulario, otra fecha por defecto) reemplaza lo escrito;
    // el que este mismo campo acaba de emitir no, para no borrar una fecha a medio escribir.
    const [seen, setSeen] = useState(value);
    if (value !== seen) {
      setSeen(value);
      if (value !== (parseNumericDate(text) ?? "")) setText(formatNumericDate(value));
    }

    // El calendario no se achica: si no cabe abajo y arriba hay más espacio, se abre hacia arriba.
    const pos = useFloatingPosition(anchorRef.current, open, { preferredHeight: CALENDAR_HEIGHT, flipBelow: CALENDAR_HEIGHT });

    const emit = (iso: string) => {
      if (iso !== value) onChange(iso);
    };

    const openCalendar = (keyboard: boolean) => {
      if (disabled) return;
      const base = (parseNumericDate(text) ?? value) || clampDate(todayISO, min, max);
      setView(firstOfMonth(base));
      setActive(base);
      focusGrid.current = keyboard;
      setOpen(true);
    };

    const close = (returnFocus = false) => {
      setOpen(false);
      focusGrid.current = false;
      if (returnFocus) inputRef.current?.focus();
    };

    const outOfRange = (iso: string) => Boolean((min && iso < min) || (max && iso > max));

    const select = (iso: string) => {
      if (outOfRange(iso)) return;
      setText(formatNumericDate(iso));
      setBlurred(false);
      emit(iso);
      close(true);
    };

    const moveTo = (iso: string) => {
      setActive(iso);
      setView(firstOfMonth(iso));
    };

    // Lleva el foco al día activo cuando se navega por el calendario con el teclado.
    useEffect(() => {
      if (!open || !pos || !focusGrid.current) return;
      focusGrid.current = false;
      popoverRef.current?.querySelector<HTMLElement>(`[data-date="${active}"]`)?.focus();
    }, [open, pos, active, view]);

    // Clic fuera del campo y del calendario: se cierra.
    useEffect(() => {
      if (!open) return;
      const onPointerDown = (e: PointerEvent) => {
        const target = e.target as Node;
        if (anchorRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
        close();
      };
      document.addEventListener("pointerdown", onPointerDown);
      return () => document.removeEventListener("pointerdown", onPointerDown);
    }, [open]);

    const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = maskDateText(e.target.value);
      setText(next);
      setBlurred(false);
      const iso = parseNumericDate(next) ?? "";
      emit(iso);
      if (iso) moveTo(iso);
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      const intoCalendar = popoverRef.current?.contains(e.relatedTarget as Node | null);
      if (!intoCalendar) close();
      const iso = parseNumericDate(text, { shortYear: true });
      if (iso) {
        setText(formatNumericDate(iso));
        emit(iso);
      }
      setBlurred(true);
      onBlur?.();
    };

    const handleInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "ArrowDown" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        openCalendar(true);
      } else if (e.key === "Escape" && open) {
        // Sin stopPropagation, Escape también cerraría el panel lateral que contiene el campo.
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };

    const handleGridKey = (e: React.KeyboardEvent<HTMLTableElement>) => {
      const date = (e.target as HTMLElement).dataset?.date;
      if (!date) return;
      let next: string | null = null;
      switch (e.key) {
        case "ArrowLeft":
          next = addDays(date, -1);
          break;
        case "ArrowRight":
          next = addDays(date, 1);
          break;
        case "ArrowUp":
          next = addDays(date, -7);
          break;
        case "ArrowDown":
          next = addDays(date, 7);
          break;
        case "Home":
          next = addDays(date, -mondayWeekday(date));
          break;
        case "End":
          next = addDays(date, 6 - mondayWeekday(date));
          break;
        case "PageUp":
          next = addMonths(date, e.shiftKey ? -12 : -1);
          break;
        case "PageDown":
          next = addMonths(date, e.shiftKey ? 12 : 1);
          break;
      }
      if (next) {
        e.preventDefault();
        focusGrid.current = true;
        moveTo(next);
      }
    };

    // Escape vuelve al campo y Tab recorre solo el calendario. Se detiene la propagación para que el
    // panel lateral (que escucha en document) no se cierre ni mueva el foco.
    const handlePopoverKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close(true);
      } else if (e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        const items = Array.from(
          popoverRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]):not([tabindex="-1"])') ?? [],
        );
        if (items.length === 0) return;
        const i = items.indexOf(document.activeElement as HTMLElement);
        const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i === items.length - 1 ? 0 : i + 1;
        items[next].focus();
      }
    };

    const changeMonth = (delta: number) => {
      // Si el foco está en un día, sigue en el mismo día del mes nuevo (el botón anterior desaparece).
      const focused = document.activeElement as HTMLElement | null;
      if (focused?.dataset?.date && popoverRef.current?.contains(focused)) focusGrid.current = true;
      moveTo(addMonths(active, delta));
    };

    // ── Texto y error ─────────────────────────────────────────────────────────────────────────
    const badText = blurred && text !== "" && !parseNumericDate(text);
    const badMessage = /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(text) ? "Esa fecha no existe." : "Escribe la fecha como dd/mm/aaaa.";
    const describedBy = badText || helperText ? `${inputId}-help` : undefined;

    // ── Calendario ────────────────────────────────────────────────────────────────────────────
    const viewYear = Number(view.slice(0, 4));
    const viewMonth = Number(view.slice(5, 7));
    const monthTitle = `${MONTHS_ES[viewMonth - 1].charAt(0).toUpperCase()}${MONTHS_ES[viewMonth - 1].slice(1)} ${viewYear}`;
    const cells: (string | null)[] = [
      ...Array<null>(mondayWeekday(view)).fill(null),
      ...Array.from({ length: daysInMonthOf(view) }, (_, i) => addDays(view, i)),
    ];
    while (cells.length % 7) cells.push(null);
    const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
    const tabbable = active.startsWith(view.slice(0, 7)) ? active : view;
    const prevDisabled = Boolean(min && addDays(view, -1) < min);
    const nextDisabled = Boolean(max && addMonths(view, 1) > max);

    const vw = typeof window === "undefined" ? CALENDAR_WIDTH + 16 : window.innerWidth;
    const width = Math.min(CALENDAR_WIDTH, vw - 16);
    const left = pos?.left !== undefined ? Math.max(8, Math.min(pos.left, vw - width - 8)) : undefined;

    const navButton = "rounded-sm p-1.5 text-tinta-3 hover:bg-tinta/[0.05] hover:text-tinta disabled:pointer-events-none disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento";

    return (
      <FieldShell
        id={inputId}
        label={label}
        helperText={badText ? badMessage : helperText}
        error={error || badText}
        required={required}
        className={containerClassName}
      >
        <div ref={anchorRef} className="relative">
          <input
            ref={inputRef}
            id={inputId}
            name={name}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            maxLength={10}
            placeholder="dd/mm/aaaa"
            aria-label={ariaLabel}
            aria-invalid={error || badText || undefined}
            aria-describedby={describedBy}
            required={required}
            disabled={disabled}
            value={text}
            onChange={handleInput}
            onBlur={handleBlur}
            onKeyDown={handleInputKey}
            onClick={() => (open ? undefined : openCalendar(false))}
            className={inputClasses({ error: error || badText, size, className: cn("cifra pr-10", className) })}
          />
          <div className="absolute inset-y-0 right-1.5 flex items-center text-tinta-3">
            <button
              type="button"
              tabIndex={-1}
              aria-label={open ? "Cerrar el calendario" : "Abrir el calendario"}
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-controls={open ? calendarId : undefined}
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (open) close();
                else {
                  inputRef.current?.focus();
                  openCalendar(false);
                }
              }}
              className="rounded-sm p-1 hover:bg-tinta/[0.05] hover:text-tinta disabled:opacity-40"
            >
              <CalendarTodayRoundedIcon className="h-[1.1rem] w-[1.1rem]" />
            </button>
          </div>
        </div>

        {open && pos
          ? createPortal(
              <div
                ref={popoverRef}
                id={calendarId}
                role="dialog"
                aria-labelledby={titleId}
                onMouseDown={(e) => e.preventDefault()}
                onKeyDown={handlePopoverKey}
                style={{ top: pos.top, bottom: pos.bottom, left, width, maxHeight: pos.maxHeight }}
                className="fixed z-[70] overflow-auto rounded-sm border border-linea bg-hoja p-3 text-tinta shadow-[0_8px_24px_-12px_rgb(0_0_0/0.25)] animate-fade-in"
              >
                <div className="mb-2 flex items-center justify-between">
                  <button type="button" aria-label="Mes anterior" disabled={prevDisabled} onClick={() => changeMonth(-1)} className={navButton}>
                    <ChevronLeftRoundedIcon className="h-5 w-5" />
                  </button>
                  <p id={titleId} aria-live="polite" className="text-sm font-medium">
                    {monthTitle}
                  </p>
                  <button type="button" aria-label="Mes siguiente" disabled={nextDisabled} onClick={() => changeMonth(1)} className={navButton}>
                    <ChevronRightRoundedIcon className="h-5 w-5" />
                  </button>
                </div>
                <table role="grid" aria-labelledby={titleId} className="w-full table-fixed border-collapse" onKeyDown={handleGridKey}>
                  <thead>
                    <tr>
                      {WEEKDAYS.map(([short, full]) => (
                        <th key={short} scope="col" abbr={full} className="pb-1 text-center text-xs font-normal text-tinta-3">
                          {short}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {weeks.map((week, w) => (
                      <tr key={w}>
                        {week.map((day, d) =>
                          day ? (
                            <td key={day} role="gridcell" aria-selected={day === value} className="p-0 text-center">
                              <button
                                type="button"
                                data-date={day}
                                tabIndex={day === tabbable ? 0 : -1}
                                aria-label={formatLongDate(day)}
                                aria-current={day === todayISO ? "date" : undefined}
                                aria-disabled={outOfRange(day) || undefined}
                                onClick={() => select(day)}
                                className={cn(
                                  "cifra mx-auto flex h-9 w-10 items-center justify-center rounded-sm text-sm transition-colors",
                                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento",
                                  day === value
                                    ? "bg-acento font-medium text-papel"
                                    : outOfRange(day)
                                      ? "cursor-not-allowed text-tinta-3/45"
                                      : "text-tinta-2 hover:bg-tinta/[0.06] hover:text-tinta",
                                  day === todayISO && day !== value && "font-medium text-tinta underline decoration-acento-vivo decoration-2 underline-offset-4",
                                )}
                              >
                                {Number(day.slice(8, 10))}
                              </button>
                            </td>
                          ) : (
                            <td key={`vacio-${w}-${d}`} aria-hidden="true" />
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="mt-2 flex justify-end border-t border-linea pt-2">
                  <button
                    type="button"
                    disabled={outOfRange(todayISO)}
                    onClick={() => select(todayISO)}
                    className="rounded-sm px-2 py-1 text-sm underline decoration-linea underline-offset-4 transition-colors hover:decoration-acento disabled:no-underline disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento"
                  >
                    Hoy
                  </button>
                </div>
              </div>,
              document.body,
            )
          : null}
      </FieldShell>
    );
  },
);
DateField.displayName = "DateField";
