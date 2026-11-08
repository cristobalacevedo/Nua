/**
 * Texto en frases del Libro: cantidades en palabras hasta diez ("dos arriendos", "una cuota") y
 * mayúscula inicial. Para cifras grandes se usan dígitos ("12 cuotas").
 */

const WORDS = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"] as const;

/** 2 → "dos"; 1 → "un" o "una" antes de un sustantivo, "uno" solo (`pronoun`); 14 → "14". */
export const numberWord = (n: number, { feminine = false, pronoun = false } = {}): string => {
  if (n === 1) return feminine ? "una" : pronoun ? "uno" : "un";
  return n >= 0 && n <= 10 ? WORDS[n] : String(n);
};

/** Cantidad con su sustantivo: (2, "arriendo", "arriendos") → "dos arriendos". */
export const countWords = (n: number, singular: string, plural: string, options: { feminine?: boolean } = {}): string =>
  `${numberWord(n, options)} ${n === 1 ? singular : plural}`;

/** Elige singular o plural sin escribir la cantidad. */
export const plural = (n: number, singular: string, pluralForm: string): string => (n === 1 ? singular : pluralForm);

export const capitalize = (text: string): string => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text);
