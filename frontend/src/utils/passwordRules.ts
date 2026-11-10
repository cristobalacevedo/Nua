/**
 * Reglas de AUTH_PASSWORD_VALIDATORS de Django mostradas en vivo en Seguridad. `ok` es null cuando
 * la regla solo se puede revisar en el servidor (contraseña común) o aún no hay nada que revisar.
 * El backend es quien decide: si rechaza la contraseña, su mensaje se muestra bajo el campo.
 */
export interface PasswordRule {
  ok: boolean | null;
  text: string;
}

export interface PasswordOwner {
  username?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
}

/** Parecida a algún dato de la persona: lo contiene o está contenida en él (aprox. de UserAttributeSimilarityValidator). */
export function resemblesOwner(password: string, owner: PasswordOwner): boolean {
  const value = password.toLowerCase();
  if (value.length < 3) return false;
  const parts = [owner.username, owner.first_name, owner.last_name, owner.email]
    .filter((v): v is string => Boolean(v))
    .flatMap((v) => [v, ...v.split(/[^\p{L}\p{N}]+/u)])
    .map((p) => p.toLowerCase())
    .filter((p) => p.length >= 3);
  return parts.some((part) => value.includes(part) || part.includes(value));
}

export function passwordRules(password: string, repeat: string, owner: PasswordOwner): PasswordRule[] {
  const filled = password.length > 0;
  return [
    { ok: filled ? password.length >= 8 : null, text: "Al menos 8 caracteres." },
    { ok: filled ? !/^\d+$/.test(password) : null, text: "No puede ser solo números." },
    { ok: filled ? !resemblesOwner(password, owner) : null, text: "No puede parecerse a tu nombre, usuario o correo." },
    { ok: null, text: "No puede ser una contraseña común (se revisa al guardar)." },
    { ok: filled && repeat.length > 0 ? password === repeat : null, text: "Las dos contraseñas nuevas coinciden." },
  ];
}

/** Lista para guardar: hay contraseña y ninguna regla falla. */
export const passwordReady = (password: string, repeat: string, owner: PasswordOwner) =>
  password.length > 0 && repeat.length > 0 && passwordRules(password, repeat, owner).every((r) => r.ok !== false);
