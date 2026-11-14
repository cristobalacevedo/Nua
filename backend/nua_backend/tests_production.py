"""Fase 7 del plan de la consola: en producción el admin de Django y la documentación de la API no existen."""
import importlib

from django.test import SimpleTestCase, override_settings
from django.urls import Resolver404, clear_url_caches, resolve

from nua_backend import urls


def reload_urls():
    clear_url_caches()
    importlib.reload(urls)


class ProductionUrlsTests(SimpleTestCase):
    def tearDown(self):
        reload_urls()  # vuelve a las rutas de la configuración real

    @override_settings(DJANGO_ADMIN_ENABLED=False, API_DOCS_ENABLED=False)
    def test_admin_and_docs_are_off(self):
        reload_urls()
        for path in ('/admin/', '/api/schema/', '/api/docs/', '/api/redoc/'):
            with self.assertRaises(Resolver404, msg=path):
                resolve(path)
        self.assertEqual(resolve('/api/health/').url_name, 'health_check')

    @override_settings(DJANGO_ADMIN_ENABLED=True, API_DOCS_ENABLED=True)
    def test_they_can_be_turned_on(self):
        reload_urls()
        self.assertEqual(resolve('/api/docs/').url_name, 'swagger-ui')
        self.assertEqual(resolve('/admin/').app_name, 'admin')
