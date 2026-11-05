"""
Zona horaria por usuario.

Cada usuario elige su zona (User.timezone). En cada petición autenticada se activa con
django.utils.timezone.activate(), así timezone.localdate() devuelve "hoy" en la zona del
usuario: lo usan el Dashboard (mes actual, cuotas vencidas) y la validación de fechas de pago.
DRF también serializa los DateTimeField en esa zona. La activación está en accounts/authentication.py.

Este módulo no importa DRF ni simplejwt porque lo usa accounts/models.py al cargar las apps.
"""
from functools import lru_cache
from zoneinfo import ZoneInfo, available_timezones

from django.conf import settings
from django.core.exceptions import ValidationError
from django.utils import timezone

DEFAULT_USER_TIMEZONE = 'America/Santiago'


@lru_cache(maxsize=1)
def _known_timezones() -> frozenset:
    return frozenset(available_timezones())


def validate_timezone_name(value):
    if value not in _known_timezones():
        raise ValidationError(
            "Zona horaria desconocida: %(value)s. Usa un nombre IANA, por ejemplo America/Santiago.",
            params={'value': value},
        )


def activate_user_timezone(user):
    name = getattr(user, 'timezone', None) or settings.TIME_ZONE
    try:
        timezone.activate(ZoneInfo(name))
    except Exception:
        timezone.deactivate()
