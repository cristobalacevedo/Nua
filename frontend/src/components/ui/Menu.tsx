import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";
import { useFloatingPosition } from "./floating";

interface MenuProps {
  anchorEl: HTMLElement | null;
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  align?: "left" | "right";
  className?: string;
  /** Rol ARIA del panel: "menu" para acciones, "dialog" para contenido libre (p. ej. notificaciones). */
  role?: "menu" | "dialog";
  "aria-label"?: string;
}

/** Panel desplegable anclado a un botón (reemplaza a Menu de MUI). */
export function Menu({ anchorEl, open, onClose, children, align = "left", className, role = "menu", ...aria }: MenuProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const pos = useFloatingPosition(anchorEl, open, { align, preferredHeight: 440 });
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || anchorEl?.contains(t)) return;
      onCloseRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        anchorEl?.focus();
      }
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && panelRef.current) {
        const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'));
        if (!items.length) return;
        e.preventDefault();
        const idx = items.indexOf(document.activeElement as HTMLElement);
        const next = e.key === "ArrowDown" ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length;
        items[next].focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, anchorEl]);

  if (!open || !pos) return null;
  return createPortal(
    <div
      ref={panelRef}
      role={role}
      aria-label={aria["aria-label"]}
      style={{ top: pos.top, bottom: pos.bottom, left: pos.left, right: pos.right, maxHeight: pos.maxHeight }}
      className={cn(
        "fixed z-[60] min-w-[180px] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 text-slate-800 shadow-2xl shadow-slate-900/15 animate-fade-in",
        "dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100",
        className,
      )}
    >
      {children}
    </div>,
    document.body,
  );
}

interface MenuItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: React.ReactNode;
  danger?: boolean;
}

export function MenuItem({ icon, danger, className, children, ...props }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors focus:outline-none [&_svg]:h-[18px] [&_svg]:w-[18px]",
        danger
          ? "text-red-600 hover:bg-red-50 focus:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10 dark:focus:bg-red-500/10"
          : "hover:bg-slate-100 focus:bg-slate-100 dark:hover:bg-slate-800 dark:focus:bg-slate-800",
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}
