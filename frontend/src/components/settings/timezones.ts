import { TIMEZONE_OPTIONS } from "../../utils/dates";

/** Zonas sugeridas; si la actual no está (se cambió por la API), se agrega para poder mostrarla. */
export const timeZoneOptionsFor = (current: string) =>
  TIMEZONE_OPTIONS.some((o) => o.value === current)
    ? TIMEZONE_OPTIONS
    : [...TIMEZONE_OPTIONS, { value: current, label: current }];

/** "Perú (Lima)" → "Perú", para la columna de Equipo. */
export const shortZoneLabel = (zone: string) =>
  (TIMEZONE_OPTIONS.find((o) => o.value === zone)?.label ?? zone).replace(/\s*\(.*\)$/, "");
