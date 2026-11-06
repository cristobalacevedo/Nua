import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";
import { FieldShell, inputClasses, type FieldSize } from "./Field";
import { useFloatingPosition } from "./floating";
import { CheckRoundedIcon, CloseRoundedIcon, KeyboardArrowDownRoundedIcon } from "./icons";
import { Spinner } from "./Spinner";

/** Normaliza para buscar sin distinguir mayúsculas ni tildes. */
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

export interface AutocompleteProps<T> {
  options: readonly T[];
  value: T | null;
  onChange: (value: T | null) => void;
  getOptionLabel?: (option: T) => string;
  isOptionEqualToValue?: (option: T, value: T) => boolean;
  getOptionKey?: (option: T) => string | number;
  /** Contenido personalizado de cada opción en la lista. */
  renderOption?: (option: T) => React.ReactNode;
  /** Filtro personalizado; por defecto busca el texto dentro de la etiqueta. */
  filterOptions?: (options: readonly T[], inputValue: string) => T[];
  onInputChange?: (inputValue: string) => void;
  label?: React.ReactNode;
  placeholder?: string;
  helperText?: React.ReactNode;
  error?: boolean;
  required?: boolean;
  disabled?: boolean;
  loading?: boolean;
  noOptionsText?: React.ReactNode;
  loadingText?: React.ReactNode;
  disableClearable?: boolean;
  size?: FieldSize;
  id?: string;
  name?: string;
  className?: string;
  onBlur?: () => void;
}

/** Combobox con búsqueda (reemplaza al Autocomplete de MUI). */
export function Autocomplete<T>({
  options,
  value,
  onChange,
  getOptionLabel = (o) => String(o ?? ""),
  isOptionEqualToValue = (a, b) => a === b,
  getOptionKey,
  renderOption,
  filterOptions,
  onInputChange,
  label,
  placeholder,
  helperText,
  error,
  required,
  disabled,
  loading,
  noOptionsText = "Sin opciones",
  loadingText = "Cargando…",
  disableClearable,
  size = "md",
  id,
  name,
  className,
  onBlur,
}: AutocompleteProps<T>) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const listId = `${inputId}-listbox`;

  const anchorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);

  const selectedLabel = value != null ? getOptionLabel(value) : "";
  const displayValue = typing ? inputValue : selectedLabel;

  const filtered = useMemo(() => {
    if (!typing || !inputValue) return [...options];
    if (filterOptions) return filterOptions(options, inputValue);
    const q = normalize(inputValue.trim());
    return options.filter((o) => normalize(getOptionLabel(o)).includes(q));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, typing, inputValue, filterOptions]);

  const pos = useFloatingPosition(anchorRef.current, open);

  // Mantiene visible la opción activa al navegar con el teclado.
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    el?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex, open]);

  const isSelected = (o: T) => value != null && isOptionEqualToValue(o, value);

  const openList = () => {
    if (disabled) return;
    setOpen(true);
    const idx = value != null ? filtered.findIndex((o) => isOptionEqualToValue(o, value)) : -1;
    setActiveIndex(idx >= 0 ? idx : 0);
  };

  const close = () => {
    setOpen(false);
    setTyping(false);
    setActiveIndex(-1);
  };

  const select = (o: T) => {
    onChange(o);
    close();
  };

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const text = e.target.value;
    setInputValue(text);
    setTyping(true);
    setOpen(true);
    setActiveIndex(0);
    onInputChange?.(text);
    if (text === "" && !disableClearable && value != null) onChange(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!open) openList();
        else setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        if (open) setActiveIndex((i) => Math.max(0, i - 1));
        break;
      case "Enter":
        if (open && activeIndex >= 0 && filtered[activeIndex] !== undefined) {
          e.preventDefault();
          select(filtered[activeIndex]);
        }
        break;
      case "Escape":
        if (open) {
          e.preventDefault();
          close();
        }
        break;
    }
  };

  const clear = () => {
    onChange(null);
    setInputValue("");
    onInputChange?.("");
    inputRef.current?.focus();
  };

  const keyOf = (o: T, i: number) => (getOptionKey ? getOptionKey(o) : `${getOptionLabel(o)}-${i}`);
  const showClear = !disableClearable && !disabled && value != null;

  return (
    <FieldShell id={inputId} label={label} helperText={helperText} error={error} required={required} className={className}>
      <div ref={anchorRef} className="relative">
        <input
          ref={inputRef}
          id={inputId}
          name={name}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
          aria-invalid={error || undefined}
          aria-describedby={helperText ? `${inputId}-help` : undefined}
          required={required}
          disabled={disabled}
          placeholder={placeholder}
          value={displayValue}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          onClick={() => (open ? undefined : openList())}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => {
            close();
            onBlur?.();
          }}
          className={inputClasses({ error, size, className: showClear ? "pr-16" : "pr-10" })}
        />
        <div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5 text-slate-400">
          {loading ? <Spinner label={null} className="mr-1 h-4 w-4 text-slate-400" /> : null}
          {showClear ? (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Limpiar"
              onMouseDown={(e) => e.preventDefault()}
              onClick={clear}
              className="rounded-md p-1 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <CloseRoundedIcon className="h-4 w-4" />
            </button>
          ) : null}
          <button
            type="button"
            tabIndex={-1}
            aria-label={open ? "Cerrar" : "Abrir"}
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (open) close();
              else {
                inputRef.current?.focus();
                openList();
              }
            }}
            className="rounded-md p-1 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <KeyboardArrowDownRoundedIcon className={cn("h-5 w-5 transition-transform", open && "rotate-180")} />
          </button>
        </div>
      </div>

      {open && pos
        ? createPortal(
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              onMouseDown={(e) => e.preventDefault()}
              style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width, maxHeight: pos.maxHeight }}
              className="fixed z-[70] m-0 list-none overflow-auto rounded-xl border border-slate-200 bg-white p-1 text-sm shadow-xl shadow-slate-900/10 animate-fade-in dark:border-slate-700 dark:bg-slate-900"
            >
              {loading && filtered.length === 0 ? (
                <li className="px-3 py-2.5 text-slate-500 dark:text-slate-400">{loadingText}</li>
              ) : filtered.length === 0 ? (
                <li className="px-3 py-2.5 text-slate-500 dark:text-slate-400">{noOptionsText}</li>
              ) : (
                filtered.map((o, i) => {
                  const selected = isSelected(o);
                  return (
                    <li
                      key={keyOf(o, i)}
                      id={`${listId}-${i}`}
                      data-index={i}
                      role="option"
                      aria-selected={selected}
                      onMouseEnter={() => setActiveIndex(i)}
                      onClick={() => select(o)}
                      className={cn(
                        "flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2",
                        i === activeIndex ? "bg-slate-100 dark:bg-slate-800" : "",
                        selected ? "font-semibold text-blue-700 dark:text-blue-300" : "text-slate-700 dark:text-slate-200",
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate">{renderOption ? renderOption(o) : getOptionLabel(o)}</span>
                      {selected ? <CheckRoundedIcon className="h-4 w-4 shrink-0" /> : null}
                    </li>
                  );
                })
              )}
            </ul>,
            document.body,
          )
        : null}
    </FieldShell>
  );
}
