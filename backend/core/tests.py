from django.test import TestCase, tag
from organizations.testing import create_member, create_superuser_member, default_organization
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status
from django.urls import reverse
from .models import Country, Region, Town, Bank, BankAccountType, Notification

User = get_user_model()

class CoreModelTests(TestCase):
    def setUp(self):
        self.user = create_member(username='coreuser', password='password')
        self.country = Country.objects.create(name='Chile')
        self.region = Region.objects.create(name='RM', country=self.country)
        self.town = Town.objects.create(name='Santiago', region=self.region)
        self.bank = Bank.objects.create(name='Banco de Chile')
        self.account_type = BankAccountType.objects.create(name='Cuenta Corriente')
        self.notification = Notification.objects.create(
            user=self.user,
            title='Test Notif',
            message='Test message',
            type='system'
        )

    def test_country_creation(self):
        self.assertEqual(str(self.country), 'Chile')

    def test_region_creation(self):
        self.assertEqual(str(self.region), 'RM')
        self.assertEqual(self.region.country, self.country)

    def test_town_creation(self):
        self.assertEqual(str(self.town), 'Santiago')
        self.assertEqual(self.town.region, self.region)

    def test_bank_creation(self):
        self.assertEqual(str(self.bank), 'Banco de Chile')

    def test_bank_account_type_creation(self):
        self.assertEqual(str(self.account_type), 'Cuenta Corriente')

    def test_notification_creation(self):
        self.assertEqual(str(self.notification), f"Test Notif - {self.user.email}")
        self.assertFalse(self.notification.is_read)

@tag('RF04')
class CoreAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        # Los catálogos van antes que el usuario: su corredora de prueba usa la comuna que ya existe.
        self.country = Country.objects.create(name='Chile')
        self.region = Region.objects.create(name='RM', country=self.country)
        self.town = Town.objects.create(name='Santiago', region=self.region)
        self.bank = Bank.objects.create(name='Banco Estado')
        self.account_type = BankAccountType.objects.create(name='Cuenta Vista')
        self.user = create_member(username='apicoreuser', password='password')
        self.client.force_authenticate(user=self.user)
        
        self.notification = Notification.objects.create(
            user=self.user,
            title='Test Notif',
            message='Message',
            type='system'
        )

    def test_list_countries(self):
        response = self.client.get(reverse('country-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['name'], 'Chile')

    def test_list_regions(self):
        response = self.client.get(reverse('region-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)

    def test_list_towns(self):
        response = self.client.get(reverse('town-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['region_name'], 'RM')

    def test_list_banks(self):
        response = self.client.get(reverse('bank-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_list_bank_account_types(self):
        response = self.client.get(reverse('bankaccounttype-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_health_check_public(self):
        unauth_client = APIClient()
        response = unauth_client.get(reverse('health_check'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data.get('status'), 'ok')

    def test_uf_value_requires_auth_and_is_cached(self):
        from unittest import mock
        from django.core.cache import cache

        cache.clear()
        self.assertEqual(APIClient().get(reverse('uf_value')).status_code, status.HTTP_401_UNAUTHORIZED)
        with mock.patch('core.uf_utils.get_uf_value', return_value=40628.14) as fetch:
            first = self.client.get(reverse('uf_value'))
            second = self.client.get(reverse('uf_value'))
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(first.data['value'], 40628.14)
        self.assertEqual(second.data, first.data)
        self.assertEqual(fetch.call_count, 1)

    def test_uf_value_is_null_when_the_api_fails(self):
        from unittest import mock
        import requests
        from django.core.cache import cache

        cache.clear()
        with mock.patch('core.uf_utils.requests.get', side_effect=requests.ConnectionError('sin red')), \
                self.assertLogs('core.uf_utils', level='WARNING') as logs:
            response = self.client.get(reverse('uf_value'))
        self.assertIn('sin red', logs.output[0])
        self.assertEqual(len(logs.output), 3)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data['value'])

    def test_uf_value_falls_back_to_the_next_source(self):
        from unittest import mock
        import requests
        from django.core.cache import cache

        def fake_get(url, timeout):
            if 'mindicador.cl' in url:
                raise requests.ReadTimeout('sin respuesta')
            response = mock.Mock()
            response.raise_for_status.return_value = None
            response.json.return_value = {'serie': [{'fecha': '2026-11-25', 'valor': 41405.45}]}
            return response

        cache.clear()
        with mock.patch('core.uf_utils.requests.get', side_effect=fake_get) as get, \
                self.assertLogs('core.uf_utils', level='WARNING') as logs:
            response = self.client.get(reverse('uf_value'))
        self.assertEqual(response.data['value'], 41405.45)
        self.assertEqual(get.call_count, 2)
        self.assertIn('mindicador.cl', logs.output[0])

    def test_notifications_endpoints(self):
        # List
        response = self.client.get(reverse('notification-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)

        # Mark read
        mark_read_url = reverse('notification-mark-read', args=[self.notification.public_id])
        response = self.client.post(mark_read_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.notification.refresh_from_db()
        self.assertTrue(self.notification.is_read)

        # Mark all read
        Notification.objects.create(user=self.user, title='Another', message='...', type='system')
        mark_all_read_url = reverse('notification-mark-all-read')
        response = self.client.post(mark_all_read_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        unread = Notification.objects.filter(user=self.user, is_read=False).count()
        self.assertEqual(unread, 0)


@tag('regression', 'DEF-02', 'RF01')
class CatalogAuthorizationTests(TestCase):
    """
    Regresión del hallazgo A2 (auditoría QA 2026-11-05): catálogos editables por cualquiera y borrado en
    cascada. Desde la fase 1 de la consola, los catálogos globales (países, regiones, comunas, bancos y
    tipos de cuenta) son de solo lectura en la API de la corredora: los mantiene el staff de Nua para todas.
    Los tipos de propiedad aceptan además los propios de cada corredora.
    """

    CATALOG_LISTS = ('country-list', 'region-list', 'town-list', 'bank-list',
                     'bankaccounttype-list', 'propertytype-list')

    def setUp(self):
        from properties.models import PropertyType

        self.user = create_member(username='plain', password='Pl4in!pass', role='USER')
        self.admin = create_member(username='admin1', password='Adm1n!pass', role='ADMIN')
        self.client = APIClient()
        self.country = Country.objects.create(name='Chile')
        self.region = Region.objects.create(name='RM', country=self.country)
        self.town = Town.objects.create(name='Santiago', region=self.region)
        self.bank = Bank.objects.create(name='Banco Estado')
        self.property_type = PropertyType.objects.create(name='Casa')

    def as_user(self, user):
        self.client.force_authenticate(user=user)
        return self.client

    def test_regular_user_can_read_all_catalogs(self):
        client = self.as_user(self.user)
        for name in self.CATALOG_LISTS:
            self.assertEqual(client.get(reverse(name)).status_code, status.HTTP_200_OK, name)

    def test_regular_user_cannot_write_catalogs(self):
        client = self.as_user(self.user)
        for name in self.CATALOG_LISTS:
            self.assertEqual(client.post(reverse(name), {'name': 'X'}, format='json').status_code,
                             status.HTTP_403_FORBIDDEN, name)
        self.assertEqual(client.patch(reverse('bank-detail', args=[self.bank.pk]), {'name': 'Otro'},
                                      format='json').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(client.delete(reverse('region-detail', args=[self.region.pk])).status_code,
                         status.HTTP_403_FORBIDDEN)
        self.assertEqual(client.delete(reverse('propertytype-detail', args=[self.property_type.public_id])).status_code,
                         status.HTTP_403_FORBIDDEN)
        self.assertTrue(Town.objects.filter(pk=self.town.pk).exists())

    def test_admin_cannot_write_global_catalogs(self):
        client = self.as_user(self.admin)
        self.assertEqual(client.post(reverse('bank-list'), {'name': 'Banco Nuevo'}, format='json').status_code,
                         status.HTTP_403_FORBIDDEN)
        response = client.patch(reverse('bank-detail', args=[self.bank.pk]), {'name': 'Otro'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertIn('Nua', response.data['detail'])
        for name, pk in (('region-detail', self.region.pk), ('country-detail', self.country.pk),
                         ('town-detail', self.town.pk)):
            self.assertEqual(client.delete(reverse(name, args=[pk])).status_code, status.HTTP_403_FORBIDDEN, name)
        self.assertTrue(Town.objects.filter(pk=self.town.pk).exists())

    def test_admin_adds_and_removes_own_property_types_but_not_global_ones(self):
        client = self.as_user(self.admin)
        response = client.post(reverse('propertytype-list'), {'name': 'Loft'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertFalse(response.data['is_global'])
        self.assertEqual(response.data['organization'], str(self.admin.organization.public_id))
        self.assertEqual(client.delete(reverse('propertytype-detail', args=[response.data['id']])).status_code,
                         status.HTTP_204_NO_CONTENT)
        # El tipo global existe para todas las corredoras: para una corredora no se puede borrar (404).
        self.assertEqual(client.delete(reverse('propertytype-detail', args=[self.property_type.public_id])).status_code,
                         status.HTTP_404_NOT_FOUND)

    def test_deleting_region_or_country_in_use_is_protected(self):
        # La API ya no los borra; el modelo sigue protegiendo el borrado en cascada (PROTECT).
        from django.db.models import ProtectedError

        with self.assertRaises(ProtectedError):
            self.region.delete()
        with self.assertRaises(ProtectedError):
            self.country.delete()
        self.assertTrue(Town.objects.filter(pk=self.town.pk).exists())

    def test_deleting_own_property_type_in_use_returns_400_not_500(self):
        from people.models import Person
        from properties.models import Property, PropertyType

        own_type = PropertyType.objects.create(name='Loft', organization=self.admin.organization)
        landlord = Person.objects.create(organization=default_organization(),
            rut='11.111.111-1', name='Ana', surname='Pérez', email='a@x.cl', phone='1', type='landlord',
            bank=self.bank, bank_account_type=BankAccountType.objects.create(name='Vista'), account_num='1',
        )
        Property.objects.create(street_name='Calle', num1='1', town=self.town, landlord=landlord,
                                property_type=own_type, size=50)
        client = APIClient(raise_request_exception=False)
        client.force_authenticate(user=self.admin)
        response = client.delete(reverse('propertytype-detail', args=[own_type.public_id]))
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(PropertyType.objects.filter(pk=own_type.pk).exists())


@tag('regression', 'DEF-02', 'RF01', 'RF12')
class NotificationAuthorizationTests(TestCase):
    """Regresión del hallazgo A2: notificaciones creadas en la bandeja de otro usuario con links externos."""

    def setUp(self):
        self.user = create_member(username='plain', password='Pl4in!pass')
        self.other = create_member(username='victim', password='V1ctim!pass')
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def payload(self, **kw):
        data = {'title': 'Aviso', 'message': 'Mensaje', 'type': 'system', 'link': '/dashboard/arriendos'}
        data.update(kw)
        return data

    def test_cannot_create_notification_for_another_user(self):
        response = self.client.post(reverse('notification-list'), self.payload(user=str(self.other.public_id)), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['user'], str(self.user.public_id))
        self.assertFalse(Notification.objects.filter(user=self.other).exists())

    def test_cannot_reassign_own_notification_to_another_user(self):
        notification = Notification.objects.create(user=self.user, title='t', message='m', type='system')
        self.client.patch(reverse('notification-detail', args=[notification.public_id]), {'user': self.other.pk}, format='json')
        notification.refresh_from_db()
        self.assertEqual(notification.user, self.user)

    def test_cannot_touch_notifications_of_another_user(self):
        notification = Notification.objects.create(user=self.other, title='t', message='m', type='system')
        url = reverse('notification-detail', args=[notification.public_id])
        self.assertEqual(self.client.get(url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.post(reverse('notification-mark-read', args=[notification.public_id])).status_code,
                         status.HTTP_404_NOT_FOUND)

    def test_link_must_be_internal_path(self):
        for link in ('http://evil.example', 'https://evil.example/x', '//evil.example', '/\\evil.example',
                     'javascript:alert(1)', '/dashboard/ arriendos'):
            response = self.client.post(reverse('notification-list'), self.payload(link=link), format='json')
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, link)
        for link in ('/dashboard/arriendos', '/dashboard/arriendos/5/pagos', '', None):
            response = self.client.post(reverse('notification-list'), self.payload(link=link), format='json')
            self.assertEqual(response.status_code, status.HTTP_201_CREATED, link)


@tag('RF13')
class SpanishDatesTests(TestCase):
    """Meses en español latinoamericano, iguales en Dashboard, comprobantes y frontend."""

    def test_month_tables(self):
        from datetime import date
        from .dates import MONTHS_ES_SHORT, month_name_es, month_short_es, month_bounds

        self.assertEqual(MONTHS_ES_SHORT, ("Ene", "Feb", "Mar", "Abr", "May", "Jun",
                                           "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"))
        self.assertEqual(month_short_es(8), "Ago")
        self.assertEqual(month_name_es(9), "septiembre")
        self.assertEqual(month_name_es(9, capitalize=True), "Septiembre")
        self.assertEqual(month_bounds(date(2026, 12, 31)), (date(2026, 12, 1), date(2027, 1, 1)))
        self.assertEqual(month_bounds(date(2026, 2, 14)), (date(2026, 2, 1), date(2026, 3, 1)))
