"""
Historial inmutable y eliminación lógica (RF11): qué queda en el historial, qué pasa al eliminar y qué le impide la
base de datos al rol con que corre la app (organizations/history_guard.py, core/soft_delete.py).
"""
import uuid
from datetime import date
from unittest import mock

from django.db import connection, transaction
from django.db.models import ProtectedError
from django.db.utils import ProgrammingError
from django.test import SimpleTestCase, TestCase, tag
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from core.models import Bank, BankAccountType
from people.models import Person
from properties.models import Expense, Payment, Property, PropertyType, Rental, RiskAssessment

from .history_guard import APPEND_ONLY, grant, history_models, revoke, soft_delete_models
from .rls import APP_ROLE, app_role, organization_context
from .testing import make_member, make_organization
from .tests_isolation import build_portfolio


def privileges(table):
    with connection.cursor() as cursor:
        cursor.execute("SELECT p FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p "
                       "WHERE has_table_privilege(%s, %s, p)", [APP_ROLE, table])
        return {row[0] for row in cursor.fetchall()}


@tag('integration', 'RF11')
class DatabaseGuardTests(TestCase):
    """La guardia: una tabla histórica o un modelo de eliminación lógica nuevos deben quedar protegidos."""

    def test_the_app_can_only_add_to_every_history_table(self):
        models = history_models()
        self.assertGreater(len(models), 10)
        for model in models:
            with self.subTest(model=model.__name__):
                self.assertEqual(privileges(model._meta.db_table), {'SELECT', 'INSERT'})

    def test_the_app_cannot_delete_portfolio_rows_nor_accounts(self):
        labels = {model._meta.label for model in soft_delete_models()}
        self.assertLessEqual({'people.Person', 'properties.Property', 'properties.Rental', 'properties.Payment',
                              'properties.Expense', 'accounts.User'}, labels)
        for model in soft_delete_models():
            with self.subTest(model=model.__name__):
                self.assertEqual(privileges(model._meta.db_table), {'SELECT', 'INSERT', 'UPDATE'})

    def test_rewriting_the_history_fails_as_the_app(self):
        org = make_organization('Corredora historial')
        data = build_portfolio(org, 'h')
        payment = Payment.objects.filter(organization=org).first()
        payment.payment_method = 'Efectivo'
        payment.save()
        table, own = Payment.history.model._meta.db_table, Payment._meta.db_table
        with organization_context(org), app_role():
            for statement in (f'UPDATE {table} SET amount = 1', f'DELETE FROM {table}', f'DELETE FROM {own}'):
                with self.subTest(statement=statement), self.assertRaisesMessage(ProgrammingError, 'permission denied'), \
                        transaction.atomic(), connection.cursor() as cursor:
                    cursor.execute(statement)
        self.assertTrue(Rental.objects.filter(pk=data['rental'].pk).exists())


@tag('integration', 'RF11')
class SoftDeleteTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = make_organization('Corredora eliminación')
        cls.titular = make_member(cls.org, 'titular', role='MASTER', first_name='Carla')
        cls.data = build_portfolio(cls.org, 'e')
        cls.bank, _ = Bank.objects.get_or_create(name='Banco E')
        cls.account_type, _ = BankAccountType.objects.get_or_create(name='Cuenta vista')

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.titular)

    def person(self, rut='15.111.111-5', type='tenant', **fields):
        return Person.objects.create(organization=self.org, rut=rut, name='Ana', surname='Reyes', type=type,
                                     email='ana@ejemplo.cl', phone='1', bank=self.bank,
                                     bank_account_type=self.account_type, account_num='1', **fields)

    def test_a_deleted_person_disappears_but_the_row_and_its_history_stay(self):
        person = self.person()
        assessment = RiskAssessment.objects.create(organization=self.org, person=person, inputs={}, score=1,
                                                   probability=0.1, level='Bajo', rent_to_income=0.2,
                                                   recommendation='', model_version='v')
        url = f'/api/tenants/{person.public_id}/'
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertFalse(Person.objects.filter(pk=person.pk).exists())
        self.assertIsNotNone(Person.all_objects.get(pk=person.pk).deleted_at)
        last = Person.history.filter(id=person.pk).first()
        self.assertEqual((last.history_type, last.history_user), ('-', self.titular))
        # SET_NULL, como en un borrado: la evaluación queda sin arrendatario.
        assessment.refresh_from_db()
        self.assertIsNone(assessment.person_id)
        # La misma persona se puede volver a registrar.
        self.assertNotEqual(self.person().pk, person.pk)

    def test_deleting_a_contract_takes_its_installments_along(self):
        rental = self.data['rental']
        Payment.objects.filter(rental=rental).update(payment_date=None)
        installments = list(Payment.objects.filter(rental=rental).values_list('pk', flat=True))
        self.assertEqual(self.client.delete(f'/api/rentals/{rental.public_id}/').status_code, 204)
        self.assertEqual(Payment.objects.filter(pk__in=installments).count(), 0)
        self.assertEqual(Payment.all_objects.filter(pk__in=installments, deleted_at__isnull=False).count(),
                         len(installments))
        self.assertEqual(Payment.history.filter(id__in=installments, history_type='-').count(), len(installments))
        # Ya sin contratos vigentes, la propiedad también se puede eliminar, y después su propietario.
        prop = self.client.get(f"/api/properties/{self.data['property'].public_id}/").data
        self.assertEqual((prop['rentals_count'], prop['available']), (0, True))
        self.assertEqual(self.client.delete(f"/api/properties/{prop['id']}/").status_code, 204)
        self.assertEqual(self.client.delete(f"/api/landlords/{self.data['landlord'].public_id}/").status_code, 204)

    def test_what_is_in_use_is_still_protected(self):
        for url in (f"/api/properties/{self.data['property'].public_id}/", f"/api/tenants/{self.data['tenant'].public_id}/"):
            with self.subTest(url=url):
                self.assertEqual(self.client.delete(url).status_code, 400)
        payment = Payment.objects.filter(rental=self.data['rental']).first()
        payment.payment_date = timezone.localdate()
        payment.save()
        with self.assertRaises(ProtectedError), transaction.atomic():
            Payment.objects.filter(pk=payment.pk).delete()
        self.assertIsNone(Payment.all_objects.get(pk=payment.pk).deleted_at)

    def test_a_deleted_expense_leaves_the_lists_and_keeps_its_row(self):
        expense = self.data['expense']
        self.assertEqual(self.client.delete(f'/api/expenses/{expense.public_id}/').status_code, 204)
        self.assertEqual(self.client.get('/api/expenses/').data['count'], 0)
        self.assertEqual(Expense.all_objects.get(pk=expense.pk).amount, expense.amount)

    def test_a_deleted_property_type_frees_its_name(self):
        created = self.client.post('/api/property-types/', {'name': 'Bodega E'}, format='json')
        self.assertEqual(self.client.delete(f"/api/property-types/{created.data['id']}/").status_code, 204)
        self.assertEqual(PropertyType.objects.filter(name='Bodega E').count(), 0)
        self.assertEqual(self.client.post('/api/property-types/', {'name': 'Bodega E'}, format='json').status_code, 201)

    def test_a_deleted_role_of_the_sii_can_be_used_again(self):
        prop = Property.objects.create(organization=self.org, street_name='Uno', num1='1', town=self.data['property'].town,
                                       landlord=self.data['landlord'], property_type=self.data['property'].property_type,
                                       size=1, rol_sii='9-9')
        prop.delete()
        prop.pk, prop.public_id, prop.deleted_at = None, uuid.uuid4(), None
        prop._state.adding = True
        prop.save()
        self.assertEqual(Property.objects.filter(rol_sii='9-9').count(), 1)

    def test_a_deleted_account_keeps_its_name_in_the_history(self):
        member = make_member(self.org, 'saliente', role='ADMIN', first_name='Mario', last_name='Lagos',
                             rut='12.345.678-5')
        self.client.force_authenticate(member)
        self.client.patch(f"/api/expenses/{self.data['expense'].public_id}/", {'amount': 123}, format='json')
        self.client.force_authenticate(self.titular)
        self.assertEqual(self.client.delete(f'/api/users/{member.public_id}/').status_code, 204)
        self.assertNotIn(str(member.public_id), [u['id'] for u in self.client.get('/api/users/').data['results']])
        self.assertEqual(Expense.history.filter(id=self.data['expense'].pk).first().history_user.get_full_name(),
                         'Mario Lagos')
        member.refresh_from_db()
        self.assertEqual((member.is_active, member.rut), (False, ''))
        # Su correo y su RUT quedan libres, y con la cuenta eliminada no se ingresa.
        again = self.client.post('/api/users/', {'email': 'saliente@ejemplo.cl', 'rut': '12.345.678-5', 'role': 'USER',
                                                 'first_name': 'Mario', 'last_name': 'Lagos',
                                                 'password': 'Cl4ve!segura'}, format='json')
        self.assertEqual(again.status_code, 201, again.data)
        self.assertEqual(User.objects.filter(first_name='Mario').count(), 2)

    def test_a_new_contract_leaves_the_first_version_of_each_installment(self):
        prop = self.client.post('/api/properties/', {
            'street_name': 'Nueva', 'num1': '1', 'town': self.data['property'].town_id, 'size': 50, 'price_clp': 1,
            'landlord': str(self.data['landlord'].public_id),
            'property_type': str(self.data['property'].property_type.public_id)}, format='json').data['id']
        rental = self.client.post('/api/rentals/', {
            'property': prop, 'tenant': str(self.person().public_id), 'price_clp': 500_000, 'duration_months': 3,
            'start_date': date(2026, 1, 5).isoformat()}, format='json').data
        versions = Payment.history.filter(rental__public_id=rental['id'])
        self.assertEqual([(v.history_type, v.history_user, v.amount) for v in versions],
                         [('+', self.titular, 500_000)] * 3)


@tag('unit', 'RF11')
class PrivilegeStatementTests(SimpleTestCase):
    """Los permisos son de PostgreSQL: en otra base, la migración no ejecuta nada."""

    def statements(self, vendor, change):
        editor = mock.Mock(**{'connection.vendor': vendor, 'quote_name.side_effect': lambda name: f'"{name}"'})
        change(editor, ['tabla_a', 'tabla_b'], APPEND_ONLY)
        return [call.args[0] for call in editor.execute.call_args_list]

    def test_one_statement_per_table(self):
        self.assertEqual(self.statements('postgresql', revoke), [
            f'REVOKE UPDATE, DELETE, TRUNCATE ON "tabla_a" FROM {APP_ROLE}',
            f'REVOKE UPDATE, DELETE, TRUNCATE ON "tabla_b" FROM {APP_ROLE}',
        ])
        self.assertEqual(self.statements('postgresql', grant), [
            f'GRANT UPDATE, DELETE, TRUNCATE ON "tabla_a" TO {APP_ROLE}',
            f'GRANT UPDATE, DELETE, TRUNCATE ON "tabla_b" TO {APP_ROLE}',
        ])

    def test_nothing_in_another_database(self):
        self.assertEqual(self.statements('sqlite', revoke) + self.statements('sqlite', grant), [])
