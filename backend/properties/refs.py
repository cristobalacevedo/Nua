"""
Referencias cortas a personas y propiedades para las respuestas que las anidan (Resumen, pagos):
el nombre y la dirección ya armados, para que el frontend no haga otra consulta.
"""


def full_name(person):
    return f"{person.name} {person.surname}".strip()


def person_ref(person):
    return {'id': person.id, 'full_name': full_name(person)}


def property_ref(prop):
    """Calle y número por un lado; el depto u oficina (num2), si lo hay, aparte."""
    return {
        'id': prop.id,
        'address': f"{prop.street_name} {prop.num1}".strip(),
        'unit': prop.num2 or '',
        'town': prop.town.name if prop.town_id else '',
    }
