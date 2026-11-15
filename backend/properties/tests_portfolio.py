"""Fase 5 del Libro: disponibilidad de las propiedades (B4) y resúmenes de personas (B5)."""
from datetime import date, datetime, timezone as dt_timezone
from decimal import Decimal
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import connection
from django.test import TestCase
from organizations.testing import create_member, create_superuser_member, default_organization
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

from core.models import Bank, BankAccountType, Town
from people.models import Person
from .models import Payment, Property, PropertyType, Rental

User = get_user_model()


def frozen(*utc_args):
    """Congela "ahora" en UTC; 15:00 UTC es mediodía en Santiago."""
    return mock.patch('django.utils.timezone.now', return_value=datetime(*utc_args, tzinfo=dt_timezone.utc))


class PortfolioBase(TestCase):
    def setUp(self):
        cache.clear()
        uf_patch = mock.patch('core.uf_utils.get_uf_value', return_value=40000.0)
        uf_patch.start()
        self.addCleanup(uf_patch.stop)
        self.client = APIClient()
        self.client.force_authenticate(user=create_member(username='broker', password='Br0ker!pass'))
        self.common = dict(email='p@ex.com', phone='+56911111111', bank=Bank.objects.create(name='Banco'),
                           bank_account_type=BankAccountType.objects.create(name='Vista'), account_num='1')
        self.town = Town.objects.create(name='Ñuñoa')
        self.casa = PropertyType.objects.create(name='Casa')
        self.depto = PropertyType.objects.create(name='Departamento')
        self.counter = 0

    def person(self, name, kind, surname='Prueba'):
        self.counter += 1
        return Person.objects.create(organization=default_organization(), rut=f'{10000000 + self.counter}-{self.counter % 10}', name=name, surname=surname,
                                     type=kind, **self.common)

    def prop(self, landlord, street='Calle', **kw):
        self.counter += 1
        kw.setdefault('property_type', self.depto)
        return Property.objects.create(street_name=street, num1=str(self.counter), town=self.town, landlord=landlord,
                                       size=50, **kw)

    def rent(self, prop, tenant, start, months=12, price=400000, **kw):
        prop.available = not kw.get('active', True)
        prop.save()
        return Rental.objects.create(property=prop, tenant=tenant, price_clp=price, duration_months=months,
                                     start_date=start, **kw)


class PropertyAvailabilityTests(PortfolioBase):
    """B4: available_since se mantiene con el ciclo de vida de los contratos."""

    def test_available_since_follows_the_rental_lifecycle(self):
        landlord, tenant = self.person('Dueña', 'landlord'), self.person('Arrendataria', 'tenant')
        with frozen(2026, 10, 1, 15, 0):
            response = self.client.post(reverse('property-list'), {
                'street_name': 'Bilbao', 'num1': '2875', 'town': self.town.id, 'landlord': str(landlord.public_id),
                'property_type': str(self.casa.public_id), 'size': 120, 'price_uf': '6900.00', 'is_uf': True,
            }, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data['available_since'], '2026-10-01')
        prop_id = response.data['id']

        def since():
            return Property.objects.get(public_id=prop_id).available_since

        with frozen(2026, 10, 5, 15, 0):
            rental = self.client.post(reverse('rental-list'), {
                'property': prop_id, 'tenant': str(tenant.public_id), 'price_clp': 900000, 'duration_months': 12,
                'start_date': '2026-10-05',
            }, format='json').data
        self.assertIsNone(since())
        url = reverse('rental-detail', args=[rental['id']])
        with frozen(2026, 11, 15, 15, 0):
            self.client.patch(url, {'active': False}, format='json')
        self.assertEqual(since(), date(2026, 11, 15))
        with frozen(2026, 11, 16, 15, 0):
            self.client.patch(url, {'active': True}, format='json')
        self.assertIsNone(since())
        with frozen(2026, 11, 20, 15, 0):
            self.assertEqual(self.client.delete(url).status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(since(), date(2026, 11, 20))

    def test_list_includes_current_rental_and_rentals_count_without_n_plus_1(self):
        landlord = self.person('Dueña', 'landlord')
        rented = self.prop(landlord, 'Arrendada')
        rental = self.rent(rented, self.person('Camila', 'tenant', 'Rojas'), date(2026, 1, 10), price=450000)
        self.prop(landlord, 'Libre')

        def list_queries():
            with frozen(2026, 11, 15, 15, 0), CaptureQueriesContext(connection) as ctx:
                response = self.client.get(reverse('property-list'), {'ordering': 'street_name'})
            return response, len(ctx.captured_queries)

        response, queries = list_queries()
        first, second = response.data['results']
        self.assertEqual(first['current_rental'], {
            'id': str(rental.public_id), 'tenant': {'id': str(rental.tenant.public_id), 'full_name': 'Camila Rojas'}, 'price_clp': 450000,
            'start_date': '2026-01-10', 'end_date': '2027-01-10', 'status': 'current',
        })
        self.assertEqual((first['rentals_count'], first['current_tenant_name']), (1, 'Camila Rojas'))
        self.assertEqual((second['current_rental'], second['rentals_count']), (None, 0))
        for i in range(3):
            self.rent(self.prop(landlord, f'Otra {i}'), self.person(f'T{i}', 'tenant'), date(2026, 2, 1))
        self.assertEqual(list_queries()[1], queries)

    def test_photos_are_uploaded_and_removed_from_the_property(self):
        import io
        import shutil
        import tempfile
        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings
        from PIL import Image

        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, ignore_errors=True)
        buffer = io.BytesIO()
        Image.new('RGB', (4, 3), 'white').save(buffer, format='PNG')
        prop = self.prop(self.person('Dueña', 'landlord'))

        with override_settings(MEDIA_ROOT=media):
            upload = SimpleUploadedFile('frente.png', buffer.getvalue(), content_type='image/png')
            response = self.client.post(reverse('propertyimage-list'), {'property': str(prop.public_id), 'image': upload},
                                        format='multipart')
            self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
            images = self.client.get(reverse('property-detail', args=[prop.public_id])).data['images']
            self.assertEqual([i['id'] for i in images], [response.data['id']])
            self.assertEqual(self.client.delete(reverse('propertyimage-detail', args=[response.data['id']])).status_code,
                             status.HTTP_204_NO_CONTENT)
            self.assertEqual(self.client.get(reverse('property-detail', args=[prop.public_id])).data['images'], [])

    def test_summary_counts_and_values_the_portfolio_in_uf(self):
        ana, bruno = self.person('Ana', 'landlord'), self.person('Bruno', 'landlord')
        self.prop(ana, 'Alameda', price_uf=Decimal('3000.00'), available=False, available_since=None)
        # Ingresada en pesos: 80.000.000 / 40.000 = 2.000 UF; la UF guardada (de otro día) no se usa.
        self.prop(ana, 'Bilbao', price_clp=80000000, price_uf=Decimal('2010.00'), property_type=self.casa,
                  available_since=date(2026, 10, 20))
        # Ingresada en UF: los pesos guardados no se usan.
        condell = self.prop(bruno, 'Condell', is_uf=True, price_uf=Decimal('1500.50'), price_clp=59000000,
                            available_since=date(2026, 9, 1))

        with frozen(2026, 11, 15, 15, 0):
            data = self.client.get(reverse('property-summary')).data
            casas = self.client.get(reverse('property-summary'), {'property_type': str(self.casa.public_id)}).data
            searched = self.client.get(reverse('property-summary'), {'search': 'condell'}).data

        self.assertEqual(data['all'], {'count': 3, 'value_uf': 6500.5})
        self.assertEqual(data['rented'], {'count': 1, 'value_uf': 3000.0})
        self.assertEqual(data['available'], {'count': 2, 'value_uf': 3500.5})
        self.assertEqual(data['landlords'], 2)
        self.assertEqual((data['oldest_available']['id'], data['oldest_available']['days']), (str(condell.public_id), 75))
        self.assertEqual((casas['all']['count'], casas['all']['value_uf']), (1, 2000.0))
        self.assertEqual(searched['all']['count'], 1)


class PeopleSummaryTests(PortfolioBase):
    """B5: resúmenes de propietarios y arrendatarios en las listas, sin una consulta por persona."""

    def test_landlord_summary(self):
        ana = self.person('Ana', 'landlord')
        self.rent(self.prop(ana, 'Uno'), self.person('T1', 'tenant'), date(2026, 1, 1), price=400000)
        self.rent(self.prop(ana, 'Dos'), self.person('T2', 'tenant'), date(2026, 1, 1), price=350000)
        self.rent(self.prop(ana, 'Tres'), self.person('T3', 'tenant'), date(2025, 1, 1), price=999999, active=False)
        self.person('Bruno', 'landlord')

        results = {p['name']: p['summary'] for p in self.client.get(reverse('landlord-list')).data['results']}
        self.assertEqual(results['Ana'], {'properties': 3, 'rented': 2, 'monthly_rent': 750000})
        self.assertEqual(results['Bruno'], {'properties': 0, 'rented': 0, 'monthly_rent': 0})

    def test_tenant_summary_with_the_next_installment_in_force(self):
        landlord = self.person('Dueña', 'landlord')
        camila = self.person('Camila', 'tenant')
        old = self.rent(self.prop(landlord, 'Vieja'), camila, date(2025, 1, 1), active=False, ended_on=date(2025, 12, 1))
        current = self.rent(self.prop(landlord, 'Actual'), camila, date(2026, 9, 3), price=450000)
        Payment.objects.create(rental=current, due_date=date(2026, 9, 3), amount=450000, payment_date=date(2026, 9, 3))
        Payment.objects.create(rental=current, due_date=date(2026, 10, 3), amount=450000)
        Payment.objects.create(rental=old, due_date=date(2025, 12, 5), amount=1)  # sin efecto, de otro contrato
        self.person('Libre', 'tenant')

        with frozen(2026, 11, 15, 15, 0):
            results = {p['name']: p for p in self.client.get(reverse('tenant-list')).data['results']}
            searched = self.client.get(reverse('tenant-list'), {'search': 'camila'}).data
        summary = results['Camila']['summary']
        self.assertEqual(summary['rentals'], 2)
        self.assertEqual(summary['active_rental']['id'], str(current.public_id))
        self.assertEqual(summary['active_rental']['property']['address'], f'Actual {current.property.num1}')
        self.assertEqual(summary['active_rental']['next_installment']['due_date'], '2026-10-03')
        self.assertEqual(results['Camila']['next_payment_date'], '2026-10-03')
        self.assertEqual(results['Libre']['summary'], {'active_rental': None, 'rentals': 0})
        self.assertEqual(searched['count'], 1)

    def test_people_summary_counts_tenants_with_rental_and_overdue(self):
        landlord = self.person('Dueña', 'landlord')
        late = self.rent(self.prop(landlord), self.person('Atrasada', 'tenant'), date(2026, 10, 1))
        Payment.objects.create(rental=late, due_date=date(2026, 11, 1), amount=1)
        on_time = self.rent(self.prop(landlord), self.person('AlDia', 'tenant'), date(2026, 10, 1))
        Payment.objects.create(rental=on_time, due_date=date(2026, 11, 30), amount=1)
        self.person('Libre', 'tenant')

        with frozen(2026, 11, 15, 15, 0):
            data = self.client.get(reverse('person-summary')).data
        self.assertEqual(data, {'landlords': 1, 'tenants': 3, 'tenants_with_rental': 2, 'tenants_overdue': 1})

    def test_people_lists_do_not_query_once_per_person(self):
        def queries(name):
            with CaptureQueriesContext(connection) as ctx:
                self.assertEqual(self.client.get(reverse(name)).status_code, status.HTTP_200_OK)
            return len(ctx.captured_queries)

        landlord = self.person('Dueña', 'landlord')
        self.rent(self.prop(landlord), self.person('T0', 'tenant'), date(2026, 1, 1))
        before = (queries('landlord-list'), queries('tenant-list'))
        for i in range(3):
            other = self.person(f'D{i}', 'landlord')
            self.rent(self.prop(other), self.person(f'T{i + 1}', 'tenant'), date(2026, 1, 1))
        self.assertEqual((queries('landlord-list'), queries('tenant-list')), before)
