"""
UF guardada en la base de datos (RF06) con el último valor como respaldo cuando ninguna fuente
responde (RNF06). La red siempre se simula: ninguna prueba consulta las fuentes reales.
"""
import unittest
from datetime import date, timedelta
from decimal import Decimal
from io import StringIO
from unittest import mock

import requests
from django.core.cache import cache
from django.core.management import CommandError, call_command
from django.db import DatabaseError, connection
from django.test import TestCase, tag
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from organizations.rls import app_role
from organizations.testing import create_member

from .models import UFValue
from .uf_utils import get_cached_uf_value, get_uf_quote

NO_NETWORK = requests.ConnectionError('sin red')


@tag('regression', 'DEF-18', 'RF06', 'RNF06')
class StoredUFTests(TestCase):
    def setUp(self):
        cache.clear()
        self.today = timezone.localdate()

    def test_the_value_obtained_is_stored_and_reused_after_a_restart(self):
        with mock.patch('core.uf_utils.get_uf_value', return_value=40628.14):
            self.assertEqual(get_cached_uf_value(self.today), 40628.14)
        self.assertEqual(UFValue.objects.get(date=self.today).value, Decimal('40628.14'))

        # Un reinicio vacía la caché en memoria: la UF del día sale de la base de datos, sin red.
        cache.clear()
        with mock.patch('core.uf_utils.get_uf_value', side_effect=AssertionError('no debe consultar')):
            quote = get_uf_quote(self.today)
        self.assertEqual(quote, {'value': 40628.14, 'date': self.today.isoformat(), 'stale': False})

    def test_without_sources_the_last_stored_value_is_used(self):
        UFValue.objects.create(date=self.today - timedelta(days=3), value=Decimal('40500.00'))
        UFValue.objects.create(date=self.today - timedelta(days=1), value=Decimal('40612.37'))
        with mock.patch('core.uf_utils.requests.get', side_effect=NO_NETWORK), \
                self.assertLogs('core.uf_utils', level='WARNING') as logs:
            quote = get_uf_quote(self.today)
        self.assertEqual(quote, {'value': 40612.37, 'date': (self.today - timedelta(days=1)).isoformat(),
                                 'stale': True})
        self.assertIn('Se usa la UF guardada', logs.output[-1])
        # El respaldo no se guarda como si fuera la UF de hoy.
        self.assertFalse(UFValue.objects.filter(date=self.today).exists())

    def test_a_future_value_is_not_used_as_the_last_known(self):
        UFValue.objects.create(date=self.today + timedelta(days=1), value=Decimal('41000.00'))
        with mock.patch('core.uf_utils.get_uf_value', return_value=None):
            self.assertIsNone(get_cached_uf_value(self.today))

    def test_after_a_failure_it_retries_and_stores_the_new_value(self):
        UFValue.objects.create(date=self.today - timedelta(days=1), value=Decimal('40612.37'))
        with mock.patch('core.uf_utils.get_uf_value', return_value=None), \
                self.assertLogs('core.uf_utils', level='WARNING'):
            self.assertTrue(get_uf_quote(self.today)['stale'])
        # Pasada la ventana de reintento (la caché del fallo dura 10 minutos), una fuente responde.
        cache.clear()
        with mock.patch('core.uf_utils.get_uf_value', return_value=40650.01):
            self.assertEqual(get_uf_quote(self.today), {'value': 40650.01, 'date': self.today.isoformat(),
                                                        'stale': False})
        self.assertEqual(UFValue.objects.get(date=self.today).value, Decimal('40650.01'))

    def test_a_database_error_does_not_break_the_request(self):
        with mock.patch('core.models.UFValue.objects.update_or_create',
                        side_effect=DatabaseError('sin disco')), \
                mock.patch('core.uf_utils.get_uf_value', return_value=40628.14), \
                self.assertLogs('core.uf_utils', level='WARNING') as logs:
            self.assertEqual(get_cached_uf_value(self.today), 40628.14)
        self.assertIn('No se pudo guardar la UF', logs.output[0])

    @unittest.skipUnless(connection.vendor == 'postgresql', "El rol nua_app es de PostgreSQL")
    def test_the_app_role_can_read_and_store_the_uf(self):
        # En producción la app corre como nua_app: la tabla nueva debe quedar con sus permisos.
        with app_role(), mock.patch('core.uf_utils.get_uf_value', return_value=40628.14):
            self.assertEqual(get_cached_uf_value(self.today), 40628.14)
            self.assertTrue(UFValue.objects.filter(date=self.today).exists())


@tag('regression', 'DEF-18', 'RF06', 'RNF06')
class UFEndpointTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.client.force_authenticate(create_member(username='ufuser', password='password'))

    def test_the_endpoint_reports_a_stale_value_with_its_date(self):
        yesterday = timezone.localdate() - timedelta(days=1)
        UFValue.objects.create(date=yesterday, value=Decimal('40612.37'))
        with mock.patch('core.uf_utils.get_uf_value', return_value=None), \
                self.assertLogs('core.uf_utils', level='WARNING'):
            data = self.client.get(reverse('uf_value')).data
        self.assertEqual(data['value'], 40612.37)
        self.assertEqual(data['value_date'], yesterday.isoformat())
        self.assertTrue(data['stale'])

    def test_the_endpoint_reports_todays_value_as_current(self):
        with mock.patch('core.uf_utils.get_uf_value', return_value=40628.14):
            data = self.client.get(reverse('uf_value')).data
        self.assertEqual((data['value'], data['value_date'], data['stale']),
                         (40628.14, timezone.localdate().isoformat(), False))

    def test_the_dashboard_uses_the_last_stored_value_when_sources_fail(self):
        UFValue.objects.create(date=timezone.localdate() - timedelta(days=2), value=Decimal('40500.00'))
        with mock.patch('core.uf_utils.get_uf_value', return_value=None), \
                self.assertLogs('core.uf_utils', level='WARNING'):
            data = self.client.get(reverse('dashboard-stats-list')).data
        self.assertEqual(data['kpis']['uf_value'], 40500.0)


@tag('RF06')
class SyncUFCommandTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_stores_todays_value_and_refreshes_the_cache(self):
        today = timezone.localdate()
        with mock.patch('core.uf_utils.get_uf_value', return_value=None):
            self.assertIsNone(get_cached_uf_value(today))
        out = StringIO()
        with mock.patch('core.management.commands.sync_uf.get_uf_value', return_value=40628.14):
            call_command('sync_uf', stdout=out)
        self.assertIn('40628.14', out.getvalue())
        self.assertEqual(UFValue.objects.get(date=today).value, Decimal('40628.14'))
        # La caché del fallo se borró: la siguiente petición ve el valor guardado.
        self.assertEqual(get_cached_uf_value(today), 40628.14)

    def test_fails_without_sources_and_keeps_the_last_value(self):
        UFValue.objects.create(date=date(2026, 11, 20), value=Decimal('40500.00'))
        with mock.patch('core.management.commands.sync_uf.get_uf_value', return_value=None), \
                self.assertRaises(CommandError):
            call_command('sync_uf')
        self.assertEqual(UFValue.objects.count(), 1)
