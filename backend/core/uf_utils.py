import logging

import requests
from django.core.cache import cache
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
            if value <= 0:
                raise ValueError(f'valor inválido: {value}')
            return value
        except (requests.RequestException, KeyError, IndexError, TypeError, ValueError) as exc:
            logger.warning("No se pudo obtener el valor de la UF desde %s: %s", url, exc)
    return None


def get_cached_uf_value(day=None):
    """UF del día con caché diaria. `day` es "hoy" en la zona del usuario. None si no hay dato."""
    day = day or timezone.localdate()
    key = f'uf_value:{day.isoformat()}'
    cached = cache.get(key)
    if cached is not None:
        return cached['value']
    value = get_uf_value()
    cache.set(key, {'value': value}, UF_CACHE_SECONDS if value is not None else UF_RETRY_SECONDS)
    return value
