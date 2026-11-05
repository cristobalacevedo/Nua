from django.utils import timezone
from rest_framework_simplejwt.authentication import JWTAuthentication

from .timezones import activate_user_timezone


class UserTimezoneJWTAuthentication(JWTAuthentication):
    """Autenticación JWT que además activa la zona horaria del usuario para el resto de la petición."""

    def authenticate(self, request):
        result = super().authenticate(request)
        if result is not None:
            activate_user_timezone(result[0])
        return result


class UserTimezoneMiddleware:
    """
    Parte cada petición en la zona por defecto (settings.TIME_ZONE) y la restablece al terminar,
    para que la zona de un usuario no se filtre a la siguiente petición atendida por el mismo hilo.
    Para la sesión del admin de Django activa aquí la zona del usuario; en la API lo hace
    UserTimezoneJWTAuthentication, porque el usuario JWT recién se conoce dentro de la vista.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        timezone.deactivate()
        user = getattr(request, 'user', None)
        if user is not None and user.is_authenticated:
            activate_user_timezone(user)
        try:
            return self.get_response(request)
        finally:
            timezone.deactivate()
