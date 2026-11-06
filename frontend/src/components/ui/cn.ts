/** Une clases de Tailwind ignorando valores falsy (sustituto mínimo de clsx). */
export function cn(...classes: Array<string | false | null | undefined | 0>): string {
  return classes.filter(Boolean).join(" ");
}
