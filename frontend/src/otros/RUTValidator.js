// Validador de RUT chileno
export const validateRUT = (rut) => {
  if (!rut || typeof rut !== "string") return false;

  // Quitar puntos y guion
  const rutLimpio = rut.replace(/\./g, "").replace(/-/g, "").toUpperCase();

  // Debe tener al menos 2 caracteres (cuerpo + DV)
  if (rutLimpio.length < 2) return false;

  const cuerpo = rutLimpio.slice(0, -1);
  const dv = rutLimpio.slice(-1);

  // Validar que el cuerpo sea numérico y tenga 7 u 8 dígitos
  if (!/^\d{7,8}$/.test(cuerpo)) return false;

  // Calcular dígito verificador
  let suma = 0;
  let multiplo = 2;

  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += parseInt(cuerpo[i], 10) * multiplo;
    multiplo = multiplo < 7 ? multiplo + 1 : 2;
  }

  const resto = suma % 11;
  const dvEsperado =
    11 - resto === 11 ? "0" :
    11 - resto === 10 ? "K" :
    (11 - resto).toString();

  return dv === dvEsperado;
};

export const formatRUT = (rut) => {
  if (!rut) return "";

  // Limpiar: quitar puntos y guiones, dejar solo números y K
  let limpio = rut.replace(/[^0-9kK]/g, "").toUpperCase();

  // Máximo 9 caracteres (8 dígitos + 1 DV)
  limpio = limpio.slice(0, 9);

  // Separar cuerpo y DV
  const cuerpo = limpio.slice(0, -1);
  const dv = limpio.slice(-1);

  // Agregar puntos cada 3 dígitos desde la derecha
  let cuerpoFormateado = "";
  let i = 0;
  for (let j = cuerpo.length - 1; j >= 0; j--) {
    cuerpoFormateado = cuerpo[j] + cuerpoFormateado;
    i++;
    if (i % 3 === 0 && j !== 0) {
      cuerpoFormateado = "." + cuerpoFormateado;
    }
  }

  return cuerpoFormateado + (dv ? "-" + dv : "");
};

// Ejemplos de uso:
// console.log(validateRUT("12.345.678-5")); // true
// console.log(validateRUT("12345678-5")); // true
// console.log(validateRUT("12.345.678-K")); // false
// console.log(validateRUT("12345678K")); // false
// console.log(validateRUT("12.345.678-9")); // false