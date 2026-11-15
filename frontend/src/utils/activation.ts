/**
 * Enlaces de activación y restablecimiento (plan de la consola, 4.8): `/activar#<uid>.<token>`, con el
 * identificador público de la cuenta en hexadecimal como `uid` (no el id entero). El token
 * va en el fragmento, que el navegador no envía al servidor; la página lo lee, lo quita de la barra de
 * direcciones y lo manda por POST a api/auth/activate/.
 */
export interface ActivationLink {
  uid: string;
  token: string;
}

/** "#3f2a…9c.cxyz-abc123" → { uid: "3f2a…9c", token: "cxyz-abc123" }; null si no tiene esa forma. */
export function parseActivationFragment(hash: string): ActivationLink | null {
  const value = hash.replace(/^#/, "").trim();
  const dot = value.indexOf(".");
  if (dot <= 0 || dot === value.length - 1) return null;
  const uid = value.slice(0, dot);
  const token = value.slice(dot + 1);
  if (!/^[A-Za-z0-9_-]+$/.test(uid) || !/^[A-Za-z0-9]+-[A-Za-z0-9]+$/.test(token)) return null;
  return { uid, token };
}
