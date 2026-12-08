/**
 * Validador de RUT chileno
 * Valida que un RUT tenga el formato correcto y el dígito verificador sea válido
 * @param rut - RUT a validar (puede incluir puntos y guión)
 * @returns true si el RUT es válido, false en caso contrario
 */
export const validateRUT = (rut: string): boolean => {
  if (!rut || typeof rut !== "string") return false;

  // Quitar puntos y guion
  const rutLimpio: string = rut.replace(/\./g, "").replace(/-/g, "").toUpperCase();

  // Debe tener al menos 2 caracteres (cuerpo + DV)
  if (rutLimpio.length < 2) return false;

  const cuerpo: string = rutLimpio.slice(0, -1);
  const dv: string = rutLimpio.slice(-1);

  // Validar que el cuerpo sea numérico y tenga 7 u 8 dígitos
  if (!/^\d{7,8}$/.test(cuerpo)) return false;

  // Calcular dígito verificador
  let suma: number = 0;
  let multiplo: number = 2;

  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += parseInt(cuerpo[i], 10) * multiplo;
    multiplo = multiplo < 7 ? multiplo + 1 : 2;
  }

  const resto: number = suma % 11;
  const dvEsperado: string =
    11 - resto === 11 ? "0" :
    11 - resto === 10 ? "K" :
    (11 - resto).toString();

  return dv === dvEsperado;
};

/**
 * Formatea un RUT agregando puntos y guión
 * @param rut - RUT sin formato o parcialmente formateado
 * @returns RUT formateado con puntos y guión (ej: "12.345.678-5")
 */
export const formatRUT = (rut: string): string => {
  if (!rut) return "";

  // Limpiar: quitar puntos y guiones, dejar solo números y K
  let limpio: string = rut.replace(/[^0-9kK]/g, "").toUpperCase();

  // Máximo 9 caracteres (8 dígitos + 1 DV)
  limpio = limpio.slice(0, 9);

  // Si no hay caracteres válidos, retornar vacío
  if (limpio.length === 0) return "";

  // Separar cuerpo y DV. Los ceros a la izquierda del cuerpo se quitan, como en el formato canónico del
  // backend (format_rut): "01234567-4" se guarda "1.234.567-4" (tabla compartida backend/testdata/rut.json).
  const cuerpo: string = limpio.slice(0, -1).replace(/^0+(?=\d)/, "");
  const dv: string = limpio.slice(-1);

  // Si solo hay un caracter, retornarlo sin formato
  if (limpio.length === 1) return limpio;

  // Agregar puntos cada 3 dígitos desde la derecha
  let cuerpoFormateado: string = "";
  let contador: number = 0;
  
  for (let j = cuerpo.length - 1; j >= 0; j--) {
    cuerpoFormateado = cuerpo[j] + cuerpoFormateado;
    contador++;
    if (contador % 3 === 0 && j !== 0) {
      cuerpoFormateado = "." + cuerpoFormateado;
    }
  }

  return cuerpoFormateado + (dv ? "-" + dv : "");
};

/**
 * Limpia un RUT removiendo todos los caracteres no válidos
 * @param rut - RUT a limpiar
 * @returns RUT limpio con solo números y K
 */
export const cleanRUT = (rut: string): string => {
  if (!rut || typeof rut !== "string") return "";
  return rut.replace(/[^0-9kK]/g, "").toUpperCase();
};

/**
 * Extrae el cuerpo (sin dígito verificador) de un RUT
 * @param rut - RUT del cual extraer el cuerpo
 * @returns Cuerpo del RUT (solo números)
 */
export const getRUTBody = (rut: string): string => {
  const limpio = cleanRUT(rut);
  return limpio.slice(0, -1);
};

/**
 * Extrae el dígito verificador de un RUT
 * @param rut - RUT del cual extraer el dígito verificador
 * @returns Dígito verificador (número o K)
 */
export const getRUTDigit = (rut: string): string => {
  const limpio = cleanRUT(rut);
  return limpio.slice(-1);
};

// Ejemplos de uso:
// console.log(validateRUT("12.345.678-5")); // true
// console.log(validateRUT("12345678-5")); // true
// console.log(validateRUT("12.345.678-K")); // false
// console.log(validateRUT("12345678K")); // false
// console.log(validateRUT("12.345.678-9")); // false

// console.log(formatRUT("123456785")); // "12.345.678-5"
// console.log(formatRUT("12345678K")); // "12.345.678-K"