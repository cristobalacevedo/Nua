import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";

type ToastTone = "ink" | "signal";

interface ToastState {
  id: number;
  message: React.ReactNode;
  tone: ToastTone;
}

interface ToastContextValue {
  /** Muestra un aviso breve abajo al centro ("Pago registrado"). `signal` para errores. */
  show: (message: React.ReactNode, options?: { tone?: ToastTone; duration?: number }) => void;
}

const ToastContext = createContext<ToastContextValue>({ show: () => {} });

export const useToast = () => useContext(ToastContext);

/**
 * Avisos breves del Libro: uno a la vez, centrados abajo, en tinta (o ladrillo si es un error).
 * El contenedor es una región `aria-live`, así los lectores de pantalla lo anuncian.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const show = useCallback<ToastContextValue["show"]>((message, options) => {
    clearTimeout(timer.current);
    setToast({ id: Date.now(), message, tone: options?.tone ?? "ink" });
    timer.current = setTimeout(() => setToast(null), options?.duration ?? 3200);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {createPortal(
        <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-[80] flex justify-center px-4">
          {toast ? (
            <div
              key={toast.id}
              className={cn(
                "max-w-md rounded-sm px-4 py-2.5 text-sm shadow-[0_12px_32px_-16px_rgb(0_0_0/0.45)] animate-slide-up motion-reduce:animate-none",
                toast.tone === "signal" ? "bg-ladrillo text-papel" : "bg-tinta text-papel",
              )}
            >
              {toast.message}
            </div>
          ) : null}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}
