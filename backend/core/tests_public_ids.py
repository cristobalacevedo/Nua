"""
Identificadores públicos (core/public_ids.py): la API de la corredora nombra cada registro por su UUID y
nunca muestra el id entero, que es correlativo y deja ver cuántos registros hay en toda la plataforma.
"""
import base64
import json
import uuid
from datetime import date

from django.db import connection
from django.test import TestCase, tag
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from accounts.activation import activation_link, user_for
from core.models import Notification
from organizations.testing import make_member, make_organization
from organizations.tests_isolation import build_portfolio, page
from properties.models import Payment, Rental

# Claves que nombran registros de la corredora: su id o una FK. Los catálogos globales de Nua (comuna,
# región, banco, tipo de cuenta) son iguales para todos y siguen con id numérico: se saltan.
REFERENCE_KEYS = {'id', 'rental_id', 'organization', 'property', 'tenant', 'landlord', 'rental', 'person', 'agent',
                  'created_by', 'updated_by', 'property_type', 'user', 'titular'}
CATALOG_KEYS = {'town', 'town_detail', 'region', 'regions', 'towns', 'bank', 'bank_account_type'}


def integer_references(data, path=''):
    """Dónde la respuesta nombra un registro con un número (debería ser un UUID)."""
    found = []
    if isinstance(data, dict):
        for key, value in data.items():
            if key in CATALOG_KEYS:
                continue
            if key in REFERENCE_KEYS and isinstance(value, int) and not isinstance(value, bool):
                found.append(f'{path}.{key}={value}')
            found += integer_references(value, f'{path}.{key}')
    elif isinstance(data, list):
        for index, item in enumerate(data):
            found += integer_references(item, f'{path}[{index}]')
    return found


def is_uuid(value):
    try:
        return str(uuid.UUID(str(value))) == str(value)
    except ValueError:
        return False


@tag('regression', 'DEF-13', 'RF02', 'RNF02')
class PublicIdResponsesTests(TestCase):
    def setUp(self):
        self.org = make_organization('Corredora A')
        self.master = make_member(self.org, 'master_a', role='MASTER')
        self.portfolio = build_portfolio(self.org, 'a', agent=self.master)
        today = timezone.localdate()
        rental = self.portfolio['rental']
        # Una cuota por cobrar este mes y un pago recibido, para que el Resumen tenga filas.
        Payment.objects.create(rental=rental, due_date=today, amount=500_000)
        Payment.objects.create(rental=rental, due_date=today.replace(day=1), amount=500_000, payment_date=today)
        Notification.objects.create(user=self.master, title='Aviso', message='-', type='system', link='/dashboard')
        self.client = APIClient()
        self.client.force_authenticate(self.master)

    def get(self, name, *args, **params):
        response = self.client.get(reverse(name, args=args), params)
        self.assertEqual(response.status_code, status.HTTP_200_OK, (name, response.data))
        return response.data

    def test_no_response_names_a_record_with_an_integer(self):
        p = self.portfolio
        responses = {
            name: self.get(name) for name in (
                'rental-list', 'payment-list', 'property-list', 'propertytype-list', 'propertyimage-list',
                'expense-list', 'landlord-list', 'tenant-list', 'person-list', 'risk-assessment-list', 'user-list',
                'user-me', 'user-agents', 'organization', 'dashboard-stats-list', 'property-summary',
                'property-filters', 'notification-list',
            )
        }
        for basename in ('rental', 'payment', 'property', 'expense', 'landlord', 'tenant', 'risk-assessment'):
            responses[f'{basename}-detail'] = self.get(f'{basename}-detail', p[basename].public_id)
        responses['user-detail'] = self.get('user-detail', self.master.public_id)
        for name, data in responses.items():
            self.assertEqual(integer_references(data), [], name)
        # Y los ids que sí vienen son UUID.
        for row in page(self.client.get(reverse('rental-list'))):
            self.assertTrue(all(is_uuid(row[k]) for k in ('id', 'property', 'tenant', 'organization')), row)

    def test_an_integer_id_is_not_found_like_any_other_missing_record(self):
        rental = self.portfolio['rental']
        by_pk = self.client.get(reverse('rental-detail', args=[rental.pk]))
        missing = self.client.get(reverse('rental-detail', args=[uuid.uuid4()]))
        self.assertEqual(by_pk.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual((by_pk.status_code, by_pk.data), (missing.status_code, missing.data))
        self.assertEqual(self.client.get(reverse('user-detail', args=[self.master.pk])).status_code,
                         status.HTTP_404_NOT_FOUND)

    def test_notifications_are_marked_read_by_public_id(self):
        notification = Notification.objects.get(user=self.master)
        response = self.client.post(reverse('notification-mark-read', args=[notification.public_id]))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        notification.refresh_from_db()
        self.assertTrue(notification.is_read)

    def test_listing_payments_does_not_query_once_per_row(self):
        """Las FK salen por UUID sin una consulta por fila (la corredora, el contrato y quién lo creó)."""
        def list_queries():
            with CaptureQueriesContext(connection) as ctx:
                self.get('payment-list', page_size=100)
            return len(ctx.captured_queries)

        before = list_queries()
        prop, tenant = self.portfolio['property'], self.portfolio['tenant']
        for month in range(2, 6):
            other = Rental.objects.create(property=prop, tenant=tenant, price_clp=1, duration_months=1,
                                          start_date=date(2026, month, 1), created_by=self.master)
            Payment.objects.create(rental=other, due_date=date(2026, month, 1), amount=1)
        self.assertEqual(list_queries(), before)


@tag('regression', 'DEF-13', 'RF02')
class PublicIdOutsideTheApiTests(TestCase):
    def setUp(self):
        self.org = make_organization('Corredora A')
        self.user = make_member(self.org, 'titular', role='MASTER', password='Cl4ve!segura')

    def test_the_token_names_the_user_by_public_id(self):
        response = APIClient().post(reverse('token_obtain_pair'), {'email': self.user.email, 'password': 'Cl4ve!segura'},
                                    format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        payload = response.data['access'].split('.')[1]
        claims = json.loads(base64.urlsafe_b64decode(payload + '=' * (-len(payload) % 4)))
        self.assertEqual(claims['user_id'], str(self.user.public_id))
        # Con ese token la API reconoce a la persona.
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        self.assertEqual(client.get(reverse('user-me')).data['id'], str(self.user.public_id))

    def test_the_activation_link_carries_the_public_id_not_the_pk(self):
        self.user.last_login = None
        self.user.save(update_fields=['last_login'])
        uid, token = activation_link(self.user).split('#', 1)[1].split('.', 1)
        self.assertEqual(uid, self.user.public_id.hex)
        self.assertEqual(user_for(uid, token), self.user)
        self.assertIsNone(user_for(str(self.user.pk), token))
