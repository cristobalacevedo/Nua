import { formatAddress, formatMoney } from "./formatters";
import type { DecimalString, Property } from "../types/api";

/** Características de la propiedad y del edificio, con el campo del modelo Property que guarda cada una. */
export const PROPERTY_EXTRAS = [
  { field: "has_balcony", label: "Balcón" },
  { field: "has_parking", label: "Estacionamiento" },
  { field: "has_garden", label: "Jardín" },
  { field: "has_patio", label: "Patio" },
  { field: "has_pool", label: "Piscina" },
  { field: "has_storage", label: "Bodega" },
  { field: "has_bbq", label: "Quincho" },
  { field: "has_terrace", label: "Terraza" },
  { field: "has_laundry", label: "Lavandería" },
] as const;

export const BUILDING_EXTRAS = [
  { field: "building_has_lift", label: "Ascensor" },
  { field: "building_has_pool", label: "Piscina" },
  { field: "building_has_gym", label: "Gimnasio" },
  { field: "building_has_laundry", label: "Lavandería" },
  { field: "building_has_bbq", label: "Quincho" },
] as const;

export type ExtraField = (typeof PROPERTY_EXTRAS)[number]["field"] | (typeof BUILDING_EXTRAS)[number]["field"];

/** "Av. Italia 1420, depto 52" */
export const propertyAddress = (p: Pick<Property, "street_name" | "num1" | "num2">) =>
  formatAddress({ address: `${p.street_name} ${p.num1}`.trim(), unit: p.num2 });

/** 3150 → "UF 3.150"; 2924.5 → "UF 2.924,50". */
export function formatUfValue(value: number | string | null | undefined): string {
  const n = Number(value);
  if (value == null || value === "" || Number.isNaN(n)) return "—";
  const rounded = Math.round(n * 100) / 100;
  const integer = Math.trunc(rounded);
  const cents = Math.round(Math.abs(rounded - integer) * 100);
  const text = Math.abs(integer).toLocaleString("es-CL");
  return `UF ${rounded < 0 ? "−" : ""}${text}${cents ? `,${String(cents).padStart(2, "0")}` : ""}`;
}

/**
 * Valor de la propiedad en UF y en pesos. Se usa el que se ingresó (`main`, según is_uf) y el otro
 * se calcula con la UF de hoy; sin UF, solo se muestra el ingresado. El otro campo guardado no se
 * usa: quedó calculado con la UF del día en que se guardó la propiedad. Si falta el ingresado, se
 * usa el que haya.
 */
export function propertyValue(
  p: Pick<Property, "price_uf" | "price_clp" | "is_uf">,
  uf: number | null | undefined,
): { main: "uf" | "clp" | null; uf: number | null; clp: number | null } {
  const priceUf = p.price_uf != null && Number(p.price_uf) > 0 ? Number(p.price_uf) : null;
  const priceClp = p.price_clp != null && p.price_clp > 0 ? p.price_clp : null;
  if (priceUf != null && (p.is_uf || priceClp == null)) {
    return { main: "uf", uf: priceUf, clp: uf ? Math.round(priceUf * uf) : null };
  }
  if (priceClp != null) return { main: "clp", uf: uf ? priceClp / uf : null, clp: priceClp };
  return { main: null, uf: null, clp: null };
}

/** Texto del valor para tablas: en UF si se puede, si no en pesos. */
export function formatPropertyValue(p: Pick<Property, "price_uf" | "price_clp" | "is_uf">, uf: number | null | undefined): string {
  const value = propertyValue(p, uf);
  return value.uf != null ? formatUfValue(value.uf) : value.clp != null ? formatMoney(value.clp) : "—";
}

/** Resumen corto: "Depto. · 52 m² · 2D 1B". */
export function propertyBrief(p: Pick<Property, "property_type_name" | "size" | "room_qty" | "bath_qty">): string {
  const type = p.property_type_name === "Departamento" ? "Depto." : p.property_type_name;
  const rooms = p.room_qty || p.bath_qty ? ` · ${p.room_qty ?? 0}D ${p.bath_qty ?? 0}B` : "";
  return `${type} · ${p.size} m²${rooms}`;
}

/** "8 %" o "7,5 %"; null si no hay porcentaje. */
export const formatPercent = (value: DecimalString | number | null | undefined): string | null =>
  Number(value) ? `${Number(value).toLocaleString("es-CL", { maximumFractionDigits: 2 })} %` : null;
