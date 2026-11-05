/**
 * Meses en español latinoamericano y fechas según la zona horaria del usuario.
 *
 * Las tablas de meses son fijas (igual que backend/core/dates.py) para no depender
 * de la versión de ICU del navegador, que abrevia distinto ("sept", "sept.", "set").
 */

export const MONTHS_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
] as const;

/** Abreviaturas de tres letras con mayúscula inicial, para etiquetas sueltas (ejes de gráficos). */
export const MONTHS_ES_SHORT = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
] as const;

/** "2026-11" -> "Nov". Devuelve el valor recibido si no tiene el formato AAAA-MM. */
export const monthShortFromPeriod = (period: string): string => {
  const month = Number(period?.split("-")[1]);
  return month >= 1 && month <= 12 ? MONTHS_ES_SHORT[month - 1] : period;
};

/**
 * Fecha YYYY-MM-DD para inputs type="date".
 * - Con timeZone (IANA): el día en esa zona; es la zona configurada por el usuario.
 * - Sin timeZone: el día local del navegador.
 * No usar toISOString(): devuelve el día UTC, que en Chile ya es "mañana" desde las ~21:00.
 */
export const toLocalISODate = (date: Date = new Date(), timeZone?: string): string => {
  if (timeZone) {
    try {
      // en-CA formatea como AAAA-MM-DD.
      return new Intl.DateTimeFormat("en-CA", {
        timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      }).format(date);
    } catch {
      // Zona inválida: se usa la del navegador.
    }
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** Desfase UTC actual de una zona, p. ej. "GMT-3". Considera el horario de verano vigente. */
export const timeZoneOffsetLabel = (timeZone: string, date: Date = new Date()): string => {
  try {
    const parts = new Intl.DateTimeFormat("es-CL", { timeZone, timeZoneName: "shortOffset" }).formatToParts(date);
    return parts.find((p) => p.type === "timeZoneName")?.value ?? "";
  } catch {
    return "";
  }
};

/** Zonas ofrecidas en Configuración. El backend acepta cualquier nombre IANA válido. */
export const TIMEZONE_OPTIONS: { value: string; label: string }[] = [
  { value: "America/Santiago", label: "Chile continental (Santiago)" },
  { value: "America/Punta_Arenas", label: "Chile, Región de Magallanes (Punta Arenas)" },
  { value: "Pacific/Easter", label: "Chile, Isla de Pascua" },
  { value: "America/Argentina/Buenos_Aires", label: "Argentina (Buenos Aires)" },
  { value: "America/La_Paz", label: "Bolivia (La Paz)" },
  { value: "America/Sao_Paulo", label: "Brasil (São Paulo)" },
  { value: "America/Bogota", label: "Colombia (Bogotá)" },
  { value: "America/Guayaquil", label: "Ecuador (Guayaquil)" },
  { value: "America/Mexico_City", label: "México (Ciudad de México)" },
  { value: "America/Asuncion", label: "Paraguay (Asunción)" },
  { value: "America/Lima", label: "Perú (Lima)" },
  { value: "America/Montevideo", label: "Uruguay (Montevideo)" },
  { value: "America/Caracas", label: "Venezuela (Caracas)" },
  { value: "Europe/Madrid", label: "España (Madrid)" },
  { value: "UTC", label: "UTC (tiempo universal)" },
];

export const DEFAULT_TIMEZONE = "America/Santiago";
