"""
Nombres de meses en español latinoamericano y utilidades de fecha.

Las tablas son fijas a propósito: no dependen del locale del sistema operativo (que en el
contenedor es inglés) ni de la versión de ICU, así el texto es el mismo en el Dashboard,
en los comprobantes PDF y en los tests. frontend/src/utils/dates.ts mantiene las mismas tablas.
"""
from datetime import date

MONTHS_ES = (
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
)

# Abreviaturas de tres letras, con mayúscula inicial para usarlas como etiqueta suelta
# (ejes de gráficos). En medio de una frase se usa MONTHS_ES en minúscula.
MONTHS_ES_SHORT = ("Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic")


def month_name_es(month: int, capitalize: bool = False) -> str:
    name = MONTHS_ES[month - 1]
    return name.capitalize() if capitalize else name


def month_short_es(month: int) -> str:
    return MONTHS_ES_SHORT[month - 1]


def month_bounds(day: date) -> tuple[date, date]:
    """Primer día del mes de `day` y primer día del mes siguiente (rango semiabierto)."""
    start = day.replace(day=1)
    next_start = start.replace(year=start.year + 1, month=1) if start.month == 12 else start.replace(month=start.month + 1)
    return start, next_start
