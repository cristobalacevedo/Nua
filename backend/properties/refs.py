"""
Referencias cortas a personas y propiedades para las respuestas que las anidan (Resumen, pagos):
el nombre y la dirección ya armados, para que el frontend no haga otra consulta. El `id` es el
identificador público (core/public_ids.py).
"""
from core.public_ids import public_id


def full_name(person):
    return f"{person.name} {person.surname}".strip()


def person_ref(person):
    return {'id': public_id(person), 'full_name': full_name(person)}


def property_ref(prop):
    """Calle y número por un lado; el depto u oficina (num2), si lo hay, aparte."""
    return {
        'id': public_id(prop),
        'address': f"{prop.street_name} {prop.num1}".strip(),
        'unit': prop.num2 or '',
        'town': prop.town.name if prop.town_id else '',
    }
