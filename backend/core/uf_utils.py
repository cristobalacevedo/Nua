import logging
import math
from decimal import Decimal

import requests
from django.core.cache import cache
from django.db import DatabaseError, transaction
from django.utils import timezone

logger = logging.getLogger(__name__)


def _serie_value(data):
    """Formato de mindicador.cl y findic.cl: la serie viene del valor más reciente al más antiguo."""
    return data['serie'][0]['valor']


def _boostr_value(data):
    return data['data']['value']


# Fuentes públicas sin clave, en orden de preferencia: si una no responde se pasa a la
# siguiente (mindicador.cl estuvo días sin responder en noviembre de 2026).
UF_SOURCES = (
    ('https://mindicador.cl/api/uf', _serie_value),
    ('https://findic.cl/api/uf', _serie_value),
    ('https://api.boostr.cl/economy/indicator/uf.json', _boostr_value),
)
# Una fuente caída no debe sumar mucho a la petición que espera la UF.
UF_TIMEOUT_SECONDS = 3
# La UF cambia una vez al día: se consulta una vez por día y, si todas las fuentes fallan,
# se vuelve a intentar a los 10 minutos para no esperar los timeouts en cada petición.
UF_CACHE_SECONDS = 24 * 60 * 60
UF_RETRY_SECONDS = 10 * 60


def get_uf_value():
    """Valor más reciente de la UF según la primera fuente que responda, o None si ninguna responde."""
    for url, parse in UF_SOURCES:
        try:
            response = requests.get(url, timeout=UF_TIMEOUT_SECONDS)
            response.raise_for_status()
            value = float(parse(response.json()))
            # NaN o infinito (una fuente que responde "NaN") tampoco es una UF: core/tests_uf_sources.py.
            if not math.isfinite(value) or value <= 0:
                raise ValueError(f'valor inválido: {value}')
            return value
        except (requests.RequestException, KeyError, IndexError, TypeError, ValueError) as exc:
            logger.warning("No se pudo obtener el valor de la UF desde %s: %s", url, exc)
    return None


def store_uf_value(day, value):
    """
    Guarda (o corrige) la UF de `day`. Un error de la base de datos no debe tumbar la petición que
    pidió la UF: se registra y la UF se sigue usando desde la caché. Va en un savepoint porque las
    peticiones corren dentro de una transacción (ATOMIC_REQUESTS).
    """
    from .models import UFValue

    try:
        with transaction.atomic():
            UFValue.objects.update_or_create(date=day, defaults={'value': Decimal(str(value)).quantize(Decimal('0.01'))})
    except DatabaseError as exc:
        logger.warning("No se pudo guardar la UF del %s: %s", day.isoformat(), exc)


def _quote_from(row, day):
    return {'value': float(row.value), 'date': row.date.isoformat(), 'stale': row.date != day}


def get_uf_quote(day=None):
    """
    UF para `day` ("hoy" en la zona del usuario) como {'value', 'date', 'stale'}:

    1. La caché del día.
    2. El valor guardado de ese día (sobrevive a un reinicio sin consultar afuera).
    3. Las fuentes externas; el valor obtenido se guarda.
    4. Si ninguna responde, el último valor guardado de un día anterior (`stale` = True, `date` es el
       día de ese valor) y se reintenta a los 10 minutos.

    `value` es None solo si nunca se ha obtenido una UF.
    """
    from .models import UFValue

    day = day or timezone.localdate()
    key = f'uf_quote:{day.isoformat()}'
    cached = cache.get(key)
    if cached is not None:
        return cached

    stored = UFValue.objects.filter(date=day).first()
    if stored is not None:
        quote = _quote_from(stored, day)
        cache.set(key, quote, UF_CACHE_SECONDS)
        return quote

    value = get_uf_value()
    if value is not None:
        store_uf_value(day, value)
        quote = {'value': value, 'date': day.isoformat(), 'stale': False}
        cache.set(key, quote, UF_CACHE_SECONDS)
        return quote

    last = UFValue.objects.filter(date__lt=day).order_by('-date').first()
    if last is not None:
        logger.warning("Se usa la UF guardada del %s porque ninguna fuente respondió.", last.date.isoformat())
    quote = _quote_from(last, day) if last is not None else {'value': None, 'date': None, 'stale': False}
    cache.set(key, quote, UF_RETRY_SECONDS)
    return quote


def get_cached_uf_value(day=None):
    """UF del día (o la última conocida si las fuentes no responden), o None si nunca se obtuvo."""
    return get_uf_quote(day)['value']
