import logging

from django.test.runner import DiscoverRunner

# Pruebas basadas en propiedades (anexos/plan-pruebas-automatizadas.md, sección 4): sin plazo por ejemplo
# (el CI y Docker en Windows son lentos y el plazo daba fallas al azar) y sin la base de ejemplos en disco
# (.hypothesis/ quedaría dentro de OneDrive). Un caso que falla se imprime para reproducirlo con @example.
# hypothesis está en requirements-dev.txt; sin él, solo fallan las pruebas que lo usan.
try:
    from hypothesis import settings as hypothesis_settings
except ImportError:  # pragma: no cover
    hypothesis_settings = None
else:
    hypothesis_settings.register_profile('nua', deadline=None, database=None, print_blob=True)
    hypothesis_settings.load_profile('nua')


class QuietRequestsTestRunner(DiscoverRunner):
    """Los tests provocan cientos de respuestas 4xx a propósito (permisos, validaciones, aislamiento entre
    corredoras) y django.request registra cada una como WARNING. Durante los tests solo se muestran los
    errores; un test que provoca un 500 a propósito lo captura con assertLogs."""

    def setup_test_environment(self, **kwargs):
        super().setup_test_environment(**kwargs)
        logging.getLogger('django.request').setLevel(logging.ERROR)
