import type { PublicId } from "../types/api";

/** Forma de un UUID (el identificador público que da el backend, core/public_ids.py). */
const PUBLIC_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * El identificador público que viene en la URL (?arriendo=, /arriendos/:id/pagos…), o null si no
 * lo es: vacío, texto al azar o un id numérico de un enlace anterior. Así no se consulta la API
 * con algo que no puede existir.
 */
export function parsePublicId(value: string | null | undefined): PublicId | null {
  const trimmed = value?.trim() ?? "";
  return PUBLIC_ID_RE.test(trimmed) ? trimmed.toLowerCase() : null;
}
