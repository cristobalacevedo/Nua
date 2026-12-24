import React, { useState } from "react";
import { cn, linkClasses, useToast } from "./ui";
import { downloadFile } from "../hooks/useFile";

interface DownloadLinkProps {
  /** Ruta en la API (se pide con la sesión). */
  path: string;
  filename: string;
  children: React.ReactNode;
  className?: string;
  "aria-label"?: string;
}

/** Descarga un PDF que la API entrega solo con sesión. Un clic aquí no abre la fila que lo contiene. */
export function DownloadLink({ path, filename, children, className, ...props }: DownloadLinkProps) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const download = async (event: React.MouseEvent) => {
    event.stopPropagation();
    setBusy(true);
    try {
      await downloadFile(path, filename);
    } catch {
      // El cuerpo del error llega como archivo: no hay un mensaje que leer.
      toast.show("No se pudo descargar el documento. Intenta de nuevo.", { tone: "signal" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className={cn(linkClasses, className)} onClick={download} disabled={busy} {...props}>
      {children}
    </button>
  );
}
