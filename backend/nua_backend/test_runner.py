import logging

from django.test.runner import DiscoverRunner


class QuietRequestsTestRunner(DiscoverRunner):
    """Los tests provocan cientos de respuestas 4xx a propósito (permisos, validaciones, aislamiento entre
    corredoras) y django.request registra cada una como WARNING. Durante los tests solo se muestran los
    errores; un test que provoca un 500 a propósito lo captura con assertLogs."""

    def setup_test_environment(self, **kwargs):
        super().setup_test_environment(**kwargs)
        logging.getLogger('django.request').setLevel(logging.ERROR)
