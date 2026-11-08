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
        "fixed z-[60] min-w-[180px] overflow-y-auto rounded-sm border border-linea bg-hoja py-1 text-sm text-tinta animate-fade-in",
        "shadow-[0_8px_24px_-12px_rgb(0_0_0/0.25)]",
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
        "flex w-full items-center gap-2.5 px-4 py-1.5 text-left text-sm transition-colors focus:outline-none [&_svg]:h-[18px] [&_svg]:w-[18px]",
        danger
          ? "text-ladrillo hover:bg-ladrillo/[0.06] focus:bg-ladrillo/[0.08]"
          : "text-tinta-2 hover:bg-tinta/[0.04] hover:text-tinta focus:bg-tinta/[0.06] focus:text-tinta",
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}
