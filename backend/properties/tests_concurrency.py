"""
Concurrencia real (anexos/plan-pruebas-automatizadas.md, sección 5.1, punto 3).

Varias peticiones a la vez, cada una en su hilo y con su propia conexión a PostgreSQL, liberadas juntas con
una barrera. Las reglas que protegen los bloqueos (select_for_update de la propiedad y de la corredora) y las
restricciones de la base deben dar un solo ganador, y los demás un error claro: nunca dos contratos vigentes
sobre la misma propiedad, nunca más propiedades que el cupo y nunca un 500.
"""
import threading
from datetime import date

from django.db import connection
from django.test import TransactionTestCase, tag
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from core.models import Bank, BankAccountType
from organizations.testing import default_town, make_member, make_organization, make_plan, subscribe
from people.models import Person
from properties.models import Property, PropertyType, Rental

ATTEMPTS = 5


@tag('regression', 'DEF-03')
@tag('integration', 'RF05')
class ConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.org = make_organization('Corredora concurrente')
        self.master = make_member(self.org, 'titular', role='MASTER')
        self.token = str(RefreshToken.for_user(self.master).access_token)
        self.bank = Bank.objects.create(name='Banco')
        self.account_type = BankAccountType.objects.create(name='Corriente')
        self.ptype = PropertyType.objects.create(name='Casa')
        self.landlord = self.person('landlord', '11.111.111-1')
        self.tenants = [self.person('tenant', rut) for rut in ('12.345.678-5', '13.000.000-3', '14.000.000-8',
                                                               '15.000.000-1', '16.000.000-5')]
        self.property = Property.objects.create(
            street_name='Calle Única', num1='1', town=default_town(), landlord=self.landlord,
            property_type=self.ptype, size=50, price_clp=100_000_000)

    def person(self, kind, rut):
        return Person.objects.create(organization=self.org, type=kind, rut=rut, name='Nombre', surname='Apellido',
                                     email='p@ejemplo.cl', phone='+56911111111', bank=self.bank,
                                     bank_account_type=self.account_type, account_num='1')

    def post(self, url, data):
        def call():
            client = APIClient()
            client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token}')
            return client.post(url, data() if callable(data) else data, format='json')
        return call

    def concurrently(self, calls):
        """Corre las llamadas a la vez (cada hilo con su conexión) y devuelve las respuestas en orden."""
        barrier = threading.Barrier(len(calls))
        results, errors = [None] * len(calls), []

        def run(index, call):
            try:
                barrier.wait(timeout=10)
                results[index] = call()
            except Exception as exc:  # noqa: BLE001 - se informa abajo
                errors.append(exc)
            finally:
                connection.close()

        threads = [threading.Thread(target=run, args=(i, call)) for i, call in enumerate(calls)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=60)
        self.assertEqual(errors, [])
        return results

    def statuses(self, responses):
        return sorted(r.status_code for r in responses)

    def test_simultaneous_rentals_on_one_property_leave_a_single_active_contract(self):
        calls = [self.post(reverse('rental-list'), {
            'property': str(self.property.public_id), 'tenant': str(tenant.public_id), 'price_clp': 500_000,
            'duration_months': 12, 'start_date': str(date(2026, 1, 1))}) for tenant in self.tenants]
        responses = self.concurrently(calls)
        self.assertEqual(self.statuses(responses), [201] + [400] * (ATTEMPTS - 1),
                         [getattr(r, 'data', None) for r in responses])
        self.assertEqual(Rental.objects.filter(property=self.property, active=True).count(), 1)
        rental = Rental.objects.get(property=self.property)
        self.assertEqual(rental.payments.count(), 12)
        self.property.refresh_from_db()
        self.assertFalse(self.property.available)

    def test_simultaneous_properties_never_exceed_the_plan_quota(self):
        subscribe(self.org, make_plan(kind=self.org.kind, max_properties=2), status='active')
        calls = [self.post(reverse('property-list'), {
            'street_name': f'Nueva {i}', 'num1': str(i), 'town': default_town().pk,
            'landlord': str(self.landlord.public_id), 'property_type': str(self.ptype.public_id),
            'size': 40, 'price_clp': 90_000_000}) for i in range(ATTEMPTS)]
        responses = self.concurrently(calls)
        self.assertEqual(self.statuses(responses), [201] + [403] * (ATTEMPTS - 1))
        self.assertTrue(all(r.data.get('code') == 'plan_limit' for r in responses if r.status_code == 403))
        self.assertEqual(Property.objects.filter(organization=self.org, archived_at__isnull=True).count(), 2)

    def test_simultaneous_people_with_the_same_rut_create_one_and_explain_the_rest(self):
        payload = {'rut': '9.876.543-3', 'name': 'Repetida', 'surname': 'Rut', 'email': 'r@ejemplo.cl',
                   'phone': '+56911111111', 'bank': self.bank.pk, 'bank_account_type': self.account_type.pk,
                   'account_num': '2'}
        responses = self.concurrently([self.post(reverse('landlord-list'), payload) for _ in range(ATTEMPTS)])
        self.assertEqual(self.statuses(responses), [201] + [400] * (ATTEMPTS - 1),
                         [getattr(r, 'data', None) for r in responses])
        self.assertEqual(Person.objects.filter(organization=self.org, rut='9.876.543-3', type='landlord').count(), 1)

    def test_reactivating_while_another_contract_is_created_keeps_one_active(self):
        old = Rental.objects.create(property=self.property, tenant=self.tenants[0], price_clp=400_000,
                                    duration_months=6, start_date=date(2025, 1, 1), active=False,
                                    ended_on=date(2025, 3, 1))
        reactivate = self.post(reverse('rental-detail', args=[old.public_id]), {})

        def reactivate_call():
            client = APIClient()
            client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token}')
            return client.patch(reverse('rental-detail', args=[old.public_id]), {'active': True}, format='json')

        create = self.post(reverse('rental-list'), {
            'property': str(self.property.public_id), 'tenant': str(self.tenants[1].public_id),
            'price_clp': 500_000, 'duration_months': 12, 'start_date': str(date(2026, 1, 1))})
        del reactivate
        responses = self.concurrently([reactivate_call, create])
        self.assertTrue(all(r.status_code < 500 for r in responses), [r.status_code for r in responses])
        self.assertEqual(Rental.objects.filter(property=self.property, active=True).count(), 1,
                         [(r.status_code, getattr(r, 'data', None)) for r in responses])
