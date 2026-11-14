"""
Activación y restablecimiento por enlace (plan de la consola, sección 4.8).

El enlace es `/activar#<uid>.<token>` en la app de la corredora: el token va en el fragmento, que el
navegador no envía al servidor (no queda en los logs de nginx ni en el Referer). La página lo manda por
POST a `api/auth/activate/`. El token es el de PasswordResetTokenGenerator: vence según
PASSWORD_RESET_TIMEOUT (72 horas) y deja de servir apenas se fija la contraseña, porque su hash incluye
la clave y el último ingreso.

Mientras no haya proveedor de correo (decisión 3 de la sección 10.2), el enlace se copia y lo envía
quien lo emite: hoy `manage.py activation_link`; desde la fase 5, la consola.
"""
from datetime import datetime, timedelta, timezone as dt_timezone

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.utils.encoding import force_bytes, force_str
from django.utils.http import base36_to_int, urlsafe_base64_decode, urlsafe_base64_encode

token_generator = PasswordResetTokenGenerator()


def activation_link(user):
    """El de la app de la corredora; el del staff, en la consola (CONSOLE_URL)."""
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    base = settings.CONSOLE_URL if user.platform_role else settings.FRONTEND_URL
    return f"{base.rstrip('/')}/activar#{uid}.{token_generator.make_token(user)}"


def user_for(uid, token, staff=False):
    """
    El usuario del enlace si el token sigue sirviendo; None si no (vencido, usado, de otro o alterado).
    Con staff=True, solo cuentas del staff (se activan en la consola); sin él, solo cuentas de corredora.
    """
    try:
        user = get_user_model()._default_manager.get(pk=force_str(urlsafe_base64_decode(uid or '')))
    except (ValueError, TypeError, OverflowError, get_user_model().DoesNotExist):
        return None
    # El staff no se activa desde la app de la corredora (ni al revés); las cuentas desactivadas, tampoco.
    if not user.is_active or bool(user.platform_role) != staff or not token_generator.check_token(user, token or ''):
        return None
    return user


def expires_at(token):
    """Cuándo vence el enlace (el token trae el momento en que se emitió)."""
    try:
        issued = base36_to_int(token.split('-')[0])
    except (ValueError, AttributeError, IndexError):
        return None
    origin = datetime(2001, 1, 1, tzinfo=dt_timezone.utc)
    return origin + timedelta(seconds=issued + settings.PASSWORD_RESET_TIMEOUT)


def is_activation(user):
    """Activar (la cuenta nunca se usó) o restablecer (ya tenía contraseña y entró alguna vez)."""
    return user.last_login is None
