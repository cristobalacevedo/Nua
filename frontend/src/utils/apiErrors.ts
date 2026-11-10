/**
 * Mensaje para mostrar a partir de un error de la API (DRF): `detail` o el primer error de campo.
 * Los mensajes del backend ya vienen en español; si no hay ninguno, se usa `fallback`.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  const data = (error as { response?: { data?: unknown } })?.response?.data;
  if (typeof data === "string" && data.trim() && !data.trim().startsWith("<")) return data;
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (typeof record.detail === "string") return record.detail;
    for (const value of Object.values(record)) {
      const first = Array.isArray(value) ? value[0] : value;
      if (typeof first === "string") return first;
    }
  }
  return fallback;
}

/**
 * Errores por campo de una respuesta 400 de DRF ({"username": ["Ya existe…"]}): el primer mensaje
 * de cada campo, para mostrarlo bajo el campo con `setError`. `detail` y non_field_errors no entran.
 */
export function apiFieldErrors(error: unknown): Record<string, string> {
  const data = (error as { response?: { data?: unknown } })?.response?.data;
  const fields: Record<string, string> = {};
  if (!data || typeof data !== "object" || Array.isArray(data)) return fields;
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (key === "detail" || key === "non_field_errors") continue;
    const first = Array.isArray(value) ? value[0] : value;
    if (typeof first === "string") fields[key] = first;
  }
  return fields;
}
