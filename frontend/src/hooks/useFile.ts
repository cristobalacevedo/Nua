import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../utils/api";

/** La ruta del archivo en nuestra API: la sesión solo se manda ahí, diga lo que diga el origen de la URL. */
export const filePath = (url: string): string => new URL(url, window.location.origin).pathname.replace(/^\/+/, "");

/** Un archivo que se entrega solo con sesión (`/media/…`), como URL de memoria para `<img>` o un enlace. */
export function useFileUrl(source: string | null): { url: string | null; isError: boolean } {
  const path = source ? filePath(source) : null;
  const { data, isError } = useQuery({
    queryKey: ["file", path],
    queryFn: async () => (await api.get<Blob>(path!, { responseType: "blob" })).data,
    enabled: path !== null,
    staleTime: Infinity, // cada archivo tiene su nombre: su contenido no cambia
  });
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!data) return;
    const next = URL.createObjectURL(data);
    setUrl(next);
    return () => {
      setUrl(null);
      URL.revokeObjectURL(next);
    };
  }, [data]);
  return { url, isError };
}

/** Descarga un archivo de la API (un PDF) y lo guarda con su nombre. */
export async function downloadFile(path: string, filename: string): Promise<void> {
  const { data } = await api.get<Blob>(path, { responseType: "blob" });
  const url = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  // El navegador ya tomó el archivo cuando termina el clic; se libera un poco después por si acaso.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
