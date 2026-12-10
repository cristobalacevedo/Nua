"""
Código de pago de un contrato (RF07): `NUA-` y los primeros ocho caracteres de su identificador público.

El arrendatario lo escribe en el comentario de la transferencia y la conciliación lo busca en la glosa
o la referencia de cada abono. Se deriva del `public_id`, que no cambia, así que no hace falta guardarlo.
Al buscarlo, el prefijo `NUA` es opcional: basta la secuencia de ocho caracteres (0-9, A-F) sola.
"""
import re

PREFIX = 'NUA'
CODE_LENGTH = 8
# Ocho caracteres hexadecimales que no son parte de una palabra o número más largo, con o sin "NUA-".
_CODE_RE = re.compile(r'(?<![0-9A-Z])(?:NUA[\s-]?)?([0-9A-F]{8})(?![0-9A-Z])')


def code_key(rental) -> str:
    """La parte que identifica al contrato ("3F9A1C2B")."""
    return rental.public_id.hex[:CODE_LENGTH].upper()


def payment_code(rental) -> str:
    """El código que se le da al arrendatario ("NUA-3F9A1C2B")."""
    return f'{PREFIX}-{code_key(rental)}'


def find_codes(text: str) -> set[str]:
    """Las posibles claves de contrato que aparecen en un texto (en mayúsculas, sin el prefijo)."""
    return set(_CODE_RE.findall((text or '').upper()))
