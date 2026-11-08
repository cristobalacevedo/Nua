/**
 * Utility functions for Chilean currency and monetary formatting (CLP and UF).
 */

/**
 * Formats a CLP amount with Chilean thousands separator dots (e.g., 188750144 -> "188.750.144").
 * Returns an empty string if value is null, undefined, or 0.
 */
export const formatCLP = (val: number | string | undefined | null): string => {
  if (val === undefined || val === null || val === "" || val === 0 || val === "0") {
    return "";
  }
  const num = typeof val === "number" ? val : Number(String(val).replace(/\D/g, ""));
  if (isNaN(num)) return "";
  return num.toLocaleString("es-CL");
};

/**
 * Parses a CLP formatted string back into a numeric integer (stripping dots and non-digits).
 */
export const parseCLP = (valStr: string): number => {
  const clean = valStr.replace(/\D/g, "");
  return clean ? Number(clean) : 0;
};

/**
 * Formats a UF amount with Chilean thousands separator dots and comma for decimals
 * (e.g., 4600 -> "4.600", 4600.5 -> "4.600,5", 4600.25 -> "4.600,25").
 */
export const formatUF = (val: number | string | undefined | null): string => {
  if (val === undefined || val === null || val === "" || val === 0 || val === "0") {
    return "";
  }
  const str = String(val);
  const parts = str.split(".");
  const integerPart = parts[0].replace(/\D/g, "");
  const formattedInt = integerPart ? Number(integerPart).toLocaleString("es-CL") : "0";
  if (parts.length > 1 && parts[1]) {
    return `${formattedInt},${parts[1].substring(0, 2)}`;
  }
  return formattedInt;
};

/**
 * Parses and formats real-time user input in UF fields.
 * Accepts typing dots or commas for decimals and formats the integer part with dots.
 */
export const parseUF = (valStr: string): { displayVal: string; num: number } => {
  let clean = valStr;
  if (clean.endsWith(".") && !clean.includes(",")) {
    clean = clean.slice(0, -1) + ",";
  }
  const parts = clean.split(",");
  const integerPart = parts[0].replace(/\D/g, "");
  const formattedInt = integerPart ? Number(integerPart).toLocaleString("es-CL") : "";

  let displayVal = formattedInt;
  if (parts.length > 1) {
    displayVal += "," + parts[1].replace(/\D/g, "").substring(0, 2);
  }

  const parsedNum = displayVal.replace(/\./g, "").replace(/,/g, ".");
  const num = parsedNum ? Number(parsedNum) : 0;
  return { displayVal, num };
};

/**
 * Monto en pesos para mostrar: 8420000 -> "$8.420.000", 0 -> "$0", -95000 -> "−$95.000".
 * A diferencia de formatCLP (pensado para inputs), siempre devuelve un valor con signo peso.
 * El negativo usa el signo de resta tipográfico (U+2212), que alinea con los dígitos.
 */
export const formatMoney = (val: number | null | undefined): string => {
  const num = Math.round(Number(val) || 0);
  const formatted = `$${Math.abs(num).toLocaleString("es-CL")}`;
  return num < 0 ? `−${formatted}` : formatted;
};

/** Dirección para mostrar: "Av. Italia 1420" o, con depto u oficina, "Av. Italia 1420, depto 52". */
export const formatAddress = (place: { address: string; unit?: string | null }): string =>
  place.unit ? `${place.address}, ${place.unit}` : place.address;
