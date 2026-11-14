from django.apps import AppConfig
from django.conf import settings
from django.core.checks import Warning, register


class BackofficeConfig(AppConfig):
    name = 'backoffice'
    verbose_name = 'Consola de plataforma'

    def ready(self):
        register(check_mfa_key)
        from . import schema  # noqa: F401 (registra la autenticación de la consola en el esquema OpenAPI)


def check_mfa_key(app_configs, **kwargs):
    """En producción, el secreto de MFA del staff se cifra con una clave propia, no derivada de SECRET_KEY."""
    if not settings.DEBUG and not settings.BACKOFFICE_MFA_KEY:
        return [Warning(
            "BACKOFFICE_MFA_KEY no está definida: los secretos de MFA del staff se cifran con una clave derivada "
            "de SECRET_KEY. En producción define una clave Fernet propia.",
            id='backoffice.W001',
        )]
    return []
