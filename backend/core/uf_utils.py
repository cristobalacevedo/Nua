import logging

import requests
from django.core.cache import cache
from django.utils import timezone

logger = logging.getLogger(__name__)

UF_API_URL = 'https://mindicador.cl/api/uf'
# La UF cambia una vez al día: se consulta mindicador.cl una vez por día y, si falla,
# se vuelve a intentar a los 10 minutos para no esperar el timeout en cada petición.
UF_CACHE_SECONDS = 24 * 60 * 60
UF_RETRY_SECONDS = 10 * 60


def get_uf_value():
    """Valor más reciente de la UF según mindicador.cl, o None si la API no responde."""
    try:
        response = requests.get(UF_API_URL, timeout=5)
        response.raise_for_status()
        return float(response.json()['serie'][0]['valor'])
    except (requests.RequestException, KeyError, IndexError, TypeError, ValueError) as exc:
        logger.warning("No se pudo obtener el valor de la UF: %s", exc)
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
