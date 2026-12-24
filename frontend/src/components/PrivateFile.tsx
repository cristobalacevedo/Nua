/**
 * Fotos, boletas y logo (DEF-19): la API los entrega solo con sesión, así que `<img src>` y un enlace directo no
 * sirven (el navegador no manda el token). Se piden con el cliente de la API y se muestran desde la memoria.
 */
import type { ReactNode } from "react";
import { useFileUrl } from "../hooks/useFile";
import { Skeleton, cn } from "./ui";

export function PrivateImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const { url, isError } = useFileUrl(src);
  if (isError)
    return (
      <span
        role="img"
        aria-label={alt}
        className={cn("flex min-h-16 items-center justify-center p-2 text-center text-xs text-tinta-3", className)}
      >
        No se pudo cargar
      </span>
    );
  if (!url) return <Skeleton className={cn("min-h-16", className)} />;
  return <img src={url} alt={alt} className={className} />;
}

/** La imagen, y al hacer clic se abre completa en otra pestaña. */
export function PrivateImageLink({ src, className, children }: { src: string; className?: string; children: ReactNode }) {
  const { url } = useFileUrl(src);
  return url ? (
    <a href={url} target="_blank" rel="noreferrer" className={className}>
      {children}
    </a>
  ) : (
    <div className={className}>{children}</div>
  );
}
