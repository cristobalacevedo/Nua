/** Lee el payload de un JWT (sin verificar la firma: eso lo hace el backend). */
export const decodeJwt = (token: string): Record<string, unknown> | null => {
  try {
    const base64 = token.split(".")[1]?.replace(/-/g, "+").replace(/_/g, "/");
    if (!base64) return null;
    const json = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join(""),
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
};

/** Cuántos días dura la sesión según el token (exp − iat de simplejwt); null si no se puede leer. */
export const sessionLifetimeDays = (token: string | null): number | null => {
  const payload = token ? decodeJwt(token) : null;
  const exp = Number(payload?.exp);
  const iat = Number(payload?.iat);
  if (!Number.isFinite(exp) || !Number.isFinite(iat) || exp <= iat) return null;
  return Math.max(1, Math.round((exp - iat) / 86_400));
};
