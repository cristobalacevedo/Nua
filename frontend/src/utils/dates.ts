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

// ── Fechas del "Libro" ──────────────────────────────────────────────────────────────────────────
// Trabajan con fechas ISO "AAAA-MM-DD" como texto, sin pasar por Date en UTC, y reciben "hoy"
// como parámetro (calcúlalo con toLocalISODate(new Date(), user.timezone)) para no depender del reloj.

/** Abreviaturas en minúscula para fechas dentro de texto o tablas: "03 nov", "3 abr 2026". */
export const MONTHS_ES_ABBR = [
  "ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic",
] as const;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

const parseISODate = (iso: string): { y: number; m: number; d: number } => {
  const match = ISO_DATE.exec(iso ?? "");
  if (!match) throw new RangeError(`Fecha ISO inválida: "${iso}"`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
};

const pad2 = (n: number) => String(n).padStart(2, "0");
const toISO = (y: number, m: number, d: number) => `${y}-${pad2(m)}-${pad2(d)}`;
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** "2026-11-03" → "03 nov" (columnas de tablas). */
export const formatShortDate = (iso: string): string => {
  const { m, d } = parseISODate(iso);
  return `${pad2(d)} ${MONTHS_ES_ABBR[m - 1]}`;
};

/** "2026-04-03" → "3 abr 2026" (vigencias de contratos, fichas). */
export const formatMediumDate = (iso: string): string => {
  const { y, m, d } = parseISODate(iso);
  return `${d} ${MONTHS_ES_ABBR[m - 1]} ${y}`;
};

/** "2026-11-03" → "3 de noviembre de 2026". */
export const formatLongDate = (iso: string): string => {
  const { y, m, d } = parseISODate(iso);
  return `${d} de ${MONTHS_ES[m - 1]} de ${y}`;
};

/** "2026-11-03" → "3 de noviembre" (en frases, cuando el año se entiende). */
export const formatDayMonth = (iso: string): string => {
  const { m, d } = parseISODate(iso);
  return `${d} de ${MONTHS_ES[m - 1]}`;
};

/**
 * Suma meses como relativedelta(months=n) del backend, que genera las cuotas de un contrato:
 * si el día no existe en el mes de destino, usa el último día ("2026-01-31" + 1 → "2026-02-28").
 */
export const addMonths = (iso: string, months: number): string => {
  const { y, m, d } = parseISODate(iso);
  const index = y * 12 + (m - 1) + months;
  const ty = Math.floor(index / 12);
  const tm = (index % 12) + 1;
  return toISO(ty, tm, Math.min(d, daysInMonth(ty, tm)));
};

/** Suma (o resta) días a una fecha ISO. */
export const addDays = (iso: string, days: number): string => {
  const { y, m, d } = parseISODate(iso);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return toISO(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
};

/** Días desde `from` hasta `to` (positivo si `to` es posterior). */
export const daysBetween = (from: string, to: string): number => {
  const a = parseISODate(from);
  const b = parseISODate(to);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
};

/**
 * Plazo de un vencimiento respecto de hoy:
 * "6 días de atraso", "1 día de atraso", "hoy", "mañana", "en 3 días".
 */
export const dueLabel = (dueISO: string, todayISO: string): string => {
  const late = daysBetween(dueISO, todayISO);
  if (late > 1) return `${late} días de atraso`;
  if (late === 1) return "1 día de atraso";
  if (late === 0) return "hoy";
  if (late === -1) return "mañana";
  return `en ${-late} días`;
};

/** Tiempo transcurrido: "hoy", "hace 1 día", "hace 23 días". */
export const daysAgoLabel = (iso: string, todayISO: string): string => {
  const days = daysBetween(iso, todayISO);
  if (days <= 0) return "hoy";
  return days === 1 ? "hace 1 día" : `hace ${days} días`;
};

export const WEEKDAYS_ES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"] as const;

/** "2026-11-09" → "Lunes 9 de noviembre de 2026" (antetítulo del Resumen). */
export const formatWeekdayDate = (iso: string): string => {
  const { y, m, d } = parseISODate(iso);
  const weekday = WEEKDAYS_ES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${d} de ${MONTHS_ES[m - 1]} de ${y}`;
};

/** "2026-11" o "2026-11-09" → "noviembre". */
export const monthNameFromISO = (iso: string): string => MONTHS_ES[Number(iso.slice(5, 7)) - 1] ?? iso;

/**
 * Último acceso (B8). El backend entrega la fecha y hora en la zona de quien consulta
 * ("2026-11-10T09:12:33-03:00"), así que basta con leerla: "hoy, 09:12", "ayer, 18:40" o
 * "3 nov 2026, 10:02". Sin fecha: "todavía no ingresa".
 */
export const accessLabel = (iso: string | null | undefined, todayISO: string): string => {
  if (!iso || iso.length < 16) return "todavía no ingresa";
  const day = iso.slice(0, 10);
  const time = iso.slice(11, 16);
  const days = daysBetween(day, todayISO);
  const when = days === 0 ? "hoy" : days === 1 ? "ayer" : formatMediumDate(day);
  return `${when}, ${time}`;
};
