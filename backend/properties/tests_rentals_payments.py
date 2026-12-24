"""Fase 4 del Libro: estado y cuotas de los contratos (B3) y pagos del mes (B1)."""
from datetime import date, datetime, timezone as dt_timezone
from unittest import mock

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase, tag
from organizations.testing import create_member, default_organization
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


@tag('RF05')
class RentalStatusAndInstallmentsTests(TestCase):
    """B3: término del plazo, finalización, estado del contrato y resumen de sus cuotas."""

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(user=create_member(username='broker', password='Br0ker!pass'))
        self.common = dict(email='p@ex.com', bank=Bank.objects.create(name='Banco'),
                           bank_account_type=BankAccountType.objects.create(name='Vista'), account_num='1')
        self.landlord = Person.objects.create(organization=default_organization(), rut='11111111-1', name='LL', surname='A', type='landlord', **self.common)
        self.town = Town.objects.create(name='Santiago')
        self.property_type = PropertyType.objects.create(name='Casa')
        self.counter = 0

    def make_property(self, street='Calle', **kw):
        self.counter += 1
        return Property.objects.create(street_name=street, num1=str(self.counter), town=self.town,
                                       landlord=self.landlord, property_type=self.property_type, size=50, **kw)

    def make_tenant(self, name='TT'):
        self.counter += 1
        return Person.objects.create(organization=default_organization(), rut=f'{10000000 + self.counter}-{self.counter % 10}', name=name, surname='B',
                                     type='tenant', **self.common)

    def make_rental(self, start, months, price=100000, street='Calle', tenant_name='TT', **kw):
        return Rental.objects.create(property=self.make_property(street, available=False),
                                     tenant=self.make_tenant(tenant_name), price_clp=price, duration_months=months,
                                     start_date=start, **kw)

    def post_rental(self, start, months, price=500000):
        response = self.client.post(reverse('rental-list'), {
            'property': str(self.make_property().public_id), 'tenant': str(self.make_tenant().public_id), 'price_clp': price,
            'duration_months': months, 'start_date': start,
        }, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        return response.data

    def get_rental(self, rental_id):
        return self.client.get(reverse('rental-detail', args=[rental_id])).data

    def test_end_date_follows_relativedelta_like_the_installments(self):
        with frozen(2026, 1, 20, 15, 0):
            self.assertEqual(self.post_rental('2026-01-31', 1)['end_date'], '2026-02-28')
            data = self.post_rental('2026-09-27', 12)
        self.assertEqual(data['end_date'], '2027-09-27')
        self.assertEqual(data['installments'],
                         {'total': 12, 'paid': 0, 'paid_late': 0, 'overdue': 0, 'pending': 12, 'voided': 0})
        self.assertEqual(len(data['schedule']), 12)

    def test_finalizing_voids_the_unpaid_installments_due_from_that_day(self):
        with frozen(2026, 11, 15, 15, 0):
            rental = self.post_rental('2026-09-10', 6)  # vencen el 10 de sep, oct, nov, dic, ene y feb
            first = rental['schedule'][0]['id']
            self.client.patch(reverse('payment-detail', args=[first]), {'payment_date': '2026-09-12'}, format='json')
            response = self.client.patch(reverse('rental-detail', args=[rental['id']]), {'active': False}, format='json')
            self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
            data = self.get_rental(rental['id'])
            stats = self.client.get(reverse('dashboard-stats-list')).data
            in_force = self.client.get(reverse('payment-list'), {'rental': rental['id'], 'in_force': 'true'}).data
            voided = self.client.get(reverse('payment-list'), {'rental': rental['id'], 'in_force': 'false'}).data
            unpaid = self.client.get(reverse('payment-list'), {'rental': rental['id'], 'state': 'unpaid'}).data

        self.assertEqual((data['ended_on'], data['status'], data['active']), ('2026-11-15', 'ended', False))
        self.assertEqual(data['installments'],
                         {'total': 6, 'paid': 1, 'paid_late': 1, 'overdue': 2, 'pending': 0, 'voided': 3})
        self.assertEqual(data['next_installment']['due_date'], '2026-10-10')  # la deuda anterior sigue
        self.assertEqual([s['voided'] for s in data['schedule']], [False, False, False, True, True, True])
        self.assertEqual((in_force['count'], voided['count'], unpaid['count']), (3, 3, 2))
        self.assertTrue(voided['results'][0]['voided'])
        # En el Resumen, la cuota de noviembre (vencida antes de finalizar) sigue por cobrar.
        self.assertEqual(stats['kpis']['total_expected'], 500000)
        self.assertEqual(stats['pending']['overdue']['count'], 2)
        self.assertEqual([r['due_date'] for r in stats['receivables']], ['2026-11-10'])

    def test_reactivating_clears_ended_on_and_restores_the_installments(self):
        with frozen(2026, 11, 15, 15, 0):
            rental = self.post_rental('2026-12-01', 3)
            url = reverse('rental-detail', args=[rental['id']])
            self.client.patch(url, {'active': False}, format='json')
            self.assertEqual(self.get_rental(rental['id'])['installments']['voided'], 3)
            response = self.client.patch(url, {'active': True}, format='json')
            self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
            data = self.get_rental(rental['id'])
        self.assertIsNone(data['ended_on'])
        self.assertEqual((data['status'], data['installments']['voided'], data['installments']['pending']),
                         ('upcoming', 0, 3))

    def test_ended_on_and_end_date_are_read_only(self):
        with frozen(2026, 11, 15, 15, 0):
            rental = self.post_rental('2026-11-01', 12)
            response = self.client.patch(reverse('rental-detail', args=[rental['id']]),
                                         {'ended_on': '2020-01-01', 'end_date': '2020-01-01'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual((response.data['ended_on'], response.data['end_date']), (None, '2027-11-01'))

    def test_status_field_filter_and_summary(self):
        current = self.make_rental(date(2026, 1, 1), 24, price=100000, street='Alameda', tenant_name='Ana')
        ending = self.make_rental(date(2025, 12, 1), 12, price=200000, street='Bilbao')       # termina el 1 dic
        overdue_end = self.make_rental(date(2025, 10, 1), 12, price=300000, street='Condell')  # terminó el 1 oct
        upcoming = self.make_rental(date(2026, 12, 1), 12, price=400000, street='Dublé')
        ended = self.make_rental(date(2025, 1, 1), 12, price=500000, street='Eyzaguirre', active=False,
                                 ended_on=date(2026, 1, 1))

        with frozen(2026, 11, 15, 15, 0):
            by_status = {
                s: sorted(r['id'] for r in self.client.get(reverse('rental-list'), {'status': s}).data['results'])
                for s in ['current', 'ending', 'upcoming', 'ended']
            }
            listed = {r['id']: r['status'] for r in self.client.get(reverse('rental-list')).data['results']}
            summary = self.client.get(reverse('rental-summary')).data
            searched = self.client.get(reverse('rental-summary'), {'search': 'Ana'}).data

        self.assertEqual(by_status, {'current': [str(current.public_id)], 'ending': sorted([str(ending.public_id), str(overdue_end.public_id)]),
                                     'upcoming': [str(upcoming.public_id)], 'ended': [str(ended.public_id)]})
        self.assertEqual(listed, {str(current.public_id): 'current', str(ending.public_id): 'ending', str(overdue_end.public_id): 'ending',
                                  str(upcoming.public_id): 'upcoming', str(ended.public_id): 'ended'})
        self.assertEqual(summary['active'], {'count': 4, 'monthly': 1000000})
        self.assertEqual(summary['ending'], {'count': 2, 'monthly': 500000})
        self.assertEqual(summary['upcoming'], {'count': 1, 'monthly': 400000, 'next_start': '2026-12-01'})
        self.assertEqual(summary['ended'], {'count': 1, 'monthly': 500000})
        self.assertEqual(summary['all'], {'count': 5, 'monthly': 1500000})
        self.assertEqual((searched['all']['count'], searched['active']['monthly']), (1, 100000))

    def test_tenants_without_an_active_rental(self):
        busy = self.make_rental(date(2026, 1, 1), 12, tenant_name='Ocupada').tenant
        finished = self.make_rental(date(2025, 1, 1), 12, tenant_name='Terminada', active=False).tenant
        free = self.make_tenant('Libre')
        response = self.client.get(reverse('tenant-list'), {'has_active_rental': 'false'})
        self.assertEqual(sorted(p['id'] for p in response.data['results']), sorted([str(finished.public_id), str(free.public_id)]))
        response = self.client.get(reverse('tenant-list'), {'has_active_rental': 'true'})
        self.assertEqual([p['id'] for p in response.data['results']], [str(busy.public_id)])

    def test_listing_does_not_query_once_per_rental(self):
        def list_queries():
            with CaptureQueriesContext(connection) as ctx:
                self.assertEqual(self.client.get(reverse('rental-list')).status_code, status.HTTP_200_OK)
            return len(ctx.captured_queries)

        rental = self.make_rental(date(2026, 1, 1), 2)
        Payment.objects.create(rental=rental, due_date=date(2026, 1, 1), amount=1)
        one = list_queries()
        for start in (date(2026, 2, 1), date(2026, 3, 1), date(2026, 4, 1)):
            other = self.make_rental(start, 2)
            Payment.objects.create(rental=other, due_date=start, amount=1)
        self.assertEqual(list_queries(), one)


@tag('RF07')
class PaymentFilterTests(TestCase):
    """B1: pagos del mes con estado, número de cuota y datos del contrato."""

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(user=create_member(username='broker', password='Br0ker!pass'))
        common = dict(email='p@ex.com', bank=Bank.objects.create(name='Banco'),
                      bank_account_type=BankAccountType.objects.create(name='Vista'), account_num='1')
        landlord = Person.objects.create(organization=default_organization(), rut='11111111-1', name='LL', surname='A', type='landlord', **common)
        tenant = Person.objects.create(organization=default_organization(), rut='12345678-5', name='Camila', surname='Rojas', type='tenant', **common)
        prop = Property.objects.create(street_name='Av. Italia', num1='1420', num2='depto 52',
                                       town=Town.objects.create(name='Ñuñoa'), landlord=landlord,
                                       property_type=PropertyType.objects.create(name='Casa'), size=50, available=False)
        self.rental = Rental.objects.create(property=prop, tenant=tenant, price_clp=450000, duration_months=4,
                                            start_date=date(2026, 9, 5), payment_method='Efectivo')
        self.payments = [Payment.objects.create(rental=self.rental, due_date=due, amount=450000, payment_date=paid)
                         for due, paid in [(date(2026, 9, 5), date(2026, 9, 5)), (date(2026, 10, 5), None),
                                           (date(2026, 11, 5), date(2026, 11, 9)), (date(2026, 12, 5), None)]]

    def get(self, params):
        with frozen(2026, 11, 15, 15, 0):
            return self.client.get(reverse('payment-list'), params)

    def test_month_filter_with_number_and_rental_detail(self):
        response = self.get({'month': '2026-11'})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['count'], 1)
        payment = response.data['results'][0]
        self.assertEqual((payment['id'], payment['number'], payment['voided']), (str(self.payments[2].public_id), 3, False))
        self.assertEqual(payment['rental_detail'], {
            'id': str(self.rental.public_id), 'late_fee': None, 'active': True, 'ended_on': None,
            'duration_months': 4, 'payment_method': 'Efectivo',
            'property': {'id': str(self.rental.property.public_id), 'address': 'Av. Italia 1420', 'unit': 'depto 52', 'town': 'Ñuñoa'},
            'tenant': {'id': str(self.rental.tenant.public_id), 'full_name': 'Camila Rojas'},
        })

    def test_state_filters(self):
        def ids(state):
            return [p['id'] for p in self.get({'state': state}).data['results']]

        self.assertEqual(ids('paid'), [str(self.payments[0].public_id), str(self.payments[2].public_id)])
        self.assertEqual(ids('unpaid'), [str(self.payments[1].public_id), str(self.payments[3].public_id)])
        self.assertEqual(ids('overdue'), [str(self.payments[1].public_id)])
        self.assertEqual(ids('pending'), [str(self.payments[3].public_id)])

    def test_due_date_range_and_invalid_month(self):
        response = self.get({'due_date__gte': '2026-10-01', 'due_date__lt': '2026-12-01'})
        self.assertEqual([p['number'] for p in response.data['results']], [2, 3])
        bad = self.get({'month': '2026-13'})
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('AAAA-MM', str(bad.data['month']))
