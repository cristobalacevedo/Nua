import logging
import math
from datetime import date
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
# Las mismas fuentes por año, para la UF de un día que ya pasó (canon en UF, properties/uf_canon.py).
UF_SERIES_SOURCES = ('https://mindicador.cl/api/uf/{year}', 'https://findic.cl/api/uf/{year}')
# Una fuente caída no debe sumar mucho a la petición que espera la UF.
UF_TIMEOUT_SECONDS = 3
# La UF cambia una vez al día: se consulta una vez por día y, si todas las fuentes fallan,
# se vuelve a intentar a los 10 minutos para no esperar los timeouts en cada petición.
UF_CACHE_SECONDS = 24 * 60 * 60
UF_RETRY_SECONDS = 10 * 60


def _valid_uf(raw):
    value = float(raw)
    # NaN o infinito (una fuente que responde "NaN") tampoco es una UF: core/tests_uf_sources.py.
    if not math.isfinite(value) or value <= 0:
        raise ValueError(f'valor inválido: {value}')
    return value


def get_uf_value():
    """Valor más reciente de la UF según la primera fuente que responda, o None si ninguna responde."""
    for url, parse in UF_SOURCES:
        try:
            response = requests.get(url, timeout=UF_TIMEOUT_SECONDS)
            response.raise_for_status()
            return _valid_uf(parse(response.json()))
        except (requests.RequestException, KeyError, IndexError, TypeError, ValueError) as exc:
            logger.warning("No se pudo obtener el valor de la UF desde %s: %s", url, exc)
    return None


def _cents(value):
    return Decimal(str(value)).quantize(Decimal('0.01'))


def fetch_uf_series(year):
    """{día: UF} del año según la primera fuente que responda, o {} si ninguna responde."""
    for template in UF_SERIES_SOURCES:
        url = template.format(year=year)
        try:
            response = requests.get(url, timeout=UF_TIMEOUT_SECONDS)
            response.raise_for_status()
            # mindicador.cl entrega "2026-12-31T03:00:00.000Z" y findic.cl, "2026-12-31".
            values = {date.fromisoformat(item['fecha'][:10]): _cents(_valid_uf(item['valor']))
                      for item in response.json()['serie']}
            if not values:
                raise ValueError('serie vacía')
            return values
        except (requests.RequestException, KeyError, IndexError, TypeError, ValueError) as exc:
            logger.warning("No se pudo obtener la UF de %s desde %s: %s", year, url, exc)
    return {}


def get_uf_values(days):
    """
    {día: Decimal} con la UF exacta de cada día pedido, sin aproximar: un día que no se pudo obtener no
    viene. Sale de lo guardado; si falta, se pide la serie del año y se guarda completa. Un año que
    falla se vuelve a intentar a los 10 minutos.
    """
    from .models import UFValue

    days = set(days)
    values = dict(UFValue.objects.filter(date__in=days).values_list('date', 'value'))
    today = timezone.localdate()
    if today in days and today not in values:
        quote = get_uf_quote(today)
        if quote['value'] is not None and not quote['stale']:
            values[today] = _cents(quote['value'])
    for year in sorted({day.year for day in days if day not in values and day < today}):
        failed = f'uf_series_failed:{year}'
        if cache.get(failed):
            continue
        series = fetch_uf_series(year)
        if any(day not in series for day in days if day.year == year and day not in values and day < today):
            cache.set(failed, True, UF_RETRY_SECONDS)
        if series:
            UFValue.objects.bulk_create([UFValue(date=day, value=value) for day, value in series.items()],
                                        ignore_conflicts=True)
        values.update({day: series[day] for day in days if day in series and day not in values})
    return values


def store_uf_value(day, value):
    """
    Guarda (o corrige) la UF de `day`. Un error de la base de datos no debe tumbar la petición que
    pidió la UF: se registra y la UF se sigue usando desde la caché. Va en un savepoint porque las
    peticiones corren dentro de una transacción (ATOMIC_REQUESTS).
    """
    from .models import UFValue

    try:
        with transaction.atomic():
            UFValue.objects.update_or_create(date=day, defaults={'value': _cents(value)})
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
