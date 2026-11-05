import re

def validate_rut(rut: str) -> bool:
    """
    Validador de RUT chileno
    Valida que un RUT tenga el formato correcto y el dígito verificador sea válido
    """
    if not rut or not isinstance(rut, str):
        return False

    # Quitar puntos y guion
    rut_limpio = rut.replace(".", "").replace("-", "").upper()

    # Debe tener al menos 2 caracteres (cuerpo + DV)
    if len(rut_limpio) < 2:
        return False

    cuerpo = rut_limpio[:-1]
    dv = rut_limpio[-1]

    # Validar que el cuerpo sea numérico y tenga 7 u 8 dígitos
    if not re.match(r'^\d{7,8}$', cuerpo):
        return False

    # Calcular dígito verificador
    suma = 0
    multiplo = 2

    for digit in reversed(cuerpo):
        suma += int(digit) * multiplo
        multiplo = multiplo + 1 if multiplo < 7 else 2

    resto = suma % 11
    dv_esperado = str(11 - resto)
    if dv_esperado == "11":
        dv_esperado = "0"
    elif dv_esperado == "10":
        dv_esperado = "K"

    return dv == dv_esperado

def clean_rut(rut: str) -> str:
    """
    Limpia un RUT removiendo todos los caracteres no válidos
    """
    if not rut or not isinstance(rut, str):
        return ""
    return re.sub(r'[^0-9kK]', '', rut).upper()


def format_rut(rut: str) -> str:
    """
    Formato canónico con que se guarda un RUT: puntos de miles, guion y DV en mayúscula
    ("12345678k" -> "12.345.678-K"). Es el mismo formato que muestra el frontend
    (formatRUT en RUTValidator.ts), así dos formas de escribir un RUT se guardan igual.
    Si el valor no tiene al menos cuerpo y dígito verificador, se devuelve sin cambios.
    """
    limpio = clean_rut(rut)
    if len(limpio) < 2:
        return rut
    cuerpo, dv = limpio[:-1], limpio[-1]
    return f"{int(cuerpo):,}".replace(",", ".") + f"-{dv}" if cuerpo.isdigit() else rut
