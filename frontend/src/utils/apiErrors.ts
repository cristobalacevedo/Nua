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
    // `code` acompaña a detail en los 403 de la suscripción y el plan: no es un campo.
    if (key === "detail" || key === "non_field_errors" || key === "code") continue;
    const first = Array.isArray(value) ? value[0] : value;
    if (typeof first === "string") fields[key] = first;
  }
  return fields;
}

/** Si la API respondió 404: el registro no existe, se eliminó o no está a cargo de quien consulta. */
export function isNotFound(error: unknown): boolean {
  return (error as { response?: { status?: number } })?.response?.status === 404;
}

/**
 * Mensaje de una ficha que no se pudo cargar (DEF-24): ante un 404, reintentar no sirve, así que no se
 * invita a hacerlo. `cosa` va con su artículo: "la persona", "el contrato".
 */
export function sheetLoadError(error: unknown, cosa: string): string {
  return isNotFound(error)
    ? `No encontramos ${cosa}: puede que se haya eliminado o que no esté a tu cargo.`
    : `No se pudo cargar ${cosa}. Intenta de nuevo en unos segundos.`;
}

/**
 * Código de un 403 de la API de la corredora (plan de la consola, 4.6): "plan_limit" (límite del
 * plan), "plan_feature" (función que el plan no incluye), "organization_suspended" (solo lectura) u
 * "organization_cancelled". null si la respuesta no trae uno.
 */
export function apiErrorCode(error: unknown): string | null {
  const data = (error as { response?: { data?: unknown } })?.response?.data;
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const code = (data as Record<string, unknown>).code;
    if (typeof code === "string") return code;
  }
  return null;
}
