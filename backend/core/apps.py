from django.apps import AppConfig
from django.conf import settings
from django.core.checks import Warning, register


class CoreConfig(AppConfig):
    name = 'core'

    def ready(self):
        register(check_encryption_keys)


def check_encryption_keys(app_configs, **kwargs):
    """En producción, los datos sensibles se cifran con una clave propia, no derivada de SECRET_KEY."""
    if not settings.DEBUG and not settings.FIELD_ENCRYPTION_KEYS:
        return [Warning(
            "FIELD_ENCRYPTION_KEYS no está definida: los datos bancarios, de contacto y crediticios se cifran con una "
            "clave derivada de SECRET_KEY. En producción define una clave AES-256 propia y respáldala.",
            id='core.W001',
        )]
    return []
