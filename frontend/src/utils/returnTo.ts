/**
 * Volver a la página donde se estaba después de ingresar (DEF-25): el aviso de sesión expirada dice
 * "Vuelve a ingresar para seguir donde estabas". La página va en `?volver=` del login.
 *
 * Solo se acepta una ruta de la app (`/dashboard…`): un enlace armado por otro no puede mandar a un sitio
 * ajeno después del ingreso (redirección abierta).
 */
export const RETURN_PARAM = "volver";

export function safeReturnPath(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!/^\/dashboard(?:[/?#]|$)/.test(value)) return null;
  // "/dashboard\\…" o "//…" podrían leerse como otro origen; un salto de línea, como otra cabecera.
  if (/[\\\s]/.test(value)) return null;
  return value;
}

/** `?motivo=…&volver=…` (o solo el motivo) para la página actual, si es de la app. */
export function loginPath(reason: string | null, here: { pathname: string; search?: string; hash?: string }): string {
  const params = new URLSearchParams();
  if (reason) params.set("motivo", reason);
  const back = safeReturnPath(`${here.pathname}${here.search ?? ""}${here.hash ?? ""}`);
  if (back && back !== "/dashboard") params.set(RETURN_PARAM, back);
  const query = params.toString();
  return `/login${query ? `?${query}` : ""}`;
}
