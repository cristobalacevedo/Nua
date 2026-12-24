"""
Fase 7 del plan de la consola: RLS de PostgreSQL (sección 4.4, capa 3, y sección 6.1).

Los tests corren con el dueño de las tablas (superusuario en Docker, que no queda sujeto a la RLS). Para
probarla, `app_role()` hace que la conexión actúe como `nua_app` dentro del bloque, como la app en
producción. La API se llama con un token real: `force_authenticate` se salta la autenticación, que es la
que fija la corredora en la transacción.
"""
import unittest

from django.apps import apps
from django.contrib.auth import get_user_model
from django.db import DatabaseError, connection, transaction
from django.test import TestCase, tag
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import PlatformRole
from backoffice.models import AuditEntry
from backoffice.tokens import issue_tokens
from people.models import Person
from properties.models import Expense, Payment, Property, PropertyImage, PropertyType, Rental, RiskAssessment
from documents.models import IssuedDocument
from reconciliation.models import BankMovement, BankStatement
from .models import OrganizationUsage
from .rls import OUTSIDE_RLS, PORTFOLIO_MODELS, SHARED_CATALOG_MODELS, app_role, current_organization, organization_context
from .testing import make_member, make_organization
from .tests_isolation import build_portfolio

PORTFOLIO = (Person, Property, Rental, Payment, Expense, PropertyImage, RiskAssessment, BankStatement, BankMovement,
             IssuedDocument)


@unittest.skipUnless(connection.vendor == 'postgresql', "La RLS es de PostgreSQL")
@tag('RF02')
class RowLevelSecurityTests(TestCase):
    def setUp(self):
        self.org_a = make_organization('Corredora A')
        self.org_b = make_organization('Corredora B')
        self.a = build_portfolio(self.org_a, 'a')
        self.b = build_portfolio(self.org_b, 'b', ruts=('13.456.789-9', '7.654.321-6'), rol_sii='0002-002')
        self.global_type = PropertyType.objects.create(name='Departamento global')

    def contact(self):
        person = self.a['person']
        return {'email': 'nueva@ejemplo.cl', 'phone': '+56922222222', 'bank': person.bank,
                'bank_account_type': person.bank_account_type, 'account_num': '456'}

    def test_without_variable_no_row_is_visible(self):
        with app_role():
            for model in PORTFOLIO:
                self.assertEqual(model.objects.count(), 0, model.__name__)
            # De los tipos de propiedad, solo los globales.
            self.assertEqual(list(PropertyType.objects.values_list('pk', flat=True)), [self.global_type.pk])

    def test_with_variable_only_own_rows(self):
        with app_role(), organization_context(self.org_a):
            for model in PORTFOLIO:
                rows = list(model.objects.all())
                self.assertTrue(rows, model.__name__)
                self.assertEqual({row.organization_id for row in rows}, {self.org_a.pk}, model.__name__)
            self.assertFalse(Property.objects.filter(pk=self.b['property'].pk).exists())
            self.assertEqual(set(PropertyType.objects.values_list('pk', flat=True)),
                             {self.global_type.pk, self.a['propertytype'].pk})
            # Las tablas históricas también.
            self.assertEqual(set(Property.history.values_list('organization_id', flat=True)), {self.org_a.pk})

    def test_cannot_write_into_another_organization(self):
        with app_role(), organization_context(self.org_a):
            with self.assertRaises(DatabaseError), transaction.atomic():
                Person.objects.create(organization=self.org_b, rut='9.876.543-3', name='Intrusa', surname='X',
                                      type='landlord', **self.contact())
            # Lo ajeno no se puede modificar ni borrar: para la RLS no existe.
            self.assertEqual(Property.objects.filter(pk=self.b['property'].pk).update(num1='999'), 0)
            self.assertEqual(Expense.objects.filter(pk=self.b['expense'].pk).delete()[0], 0)
            # Los tipos globales se leen, pero no se modifican.
            self.assertEqual(PropertyType.objects.filter(pk=self.global_type.pk).update(name='Otro'), 0)
        self.b['property'].refresh_from_db()
        self.assertEqual(self.b['property'].num1, '100')

    def test_audit_is_append_only_for_the_app(self):
        entry = AuditEntry.objects.create(action='organization.update', organization=self.org_a)
        with app_role():
            AuditEntry.objects.create(action='organization.update', organization=self.org_a)
            for sql in ("UPDATE {t} SET reason = 'x' WHERE id = %s", "DELETE FROM {t} WHERE id = %s"):
                with self.assertRaises(DatabaseError), transaction.atomic(), connection.cursor() as cursor:
                    cursor.execute(sql.format(t=AuditEntry._meta.db_table), [entry.pk])

    def test_organization_context_restores_the_previous_value(self):
        with transaction.atomic():
            self.assertIsNone(current_organization())
            with organization_context(self.org_a):
                self.assertEqual(current_organization(), self.org_a.pk)
                with organization_context(self.org_b):
                    self.assertEqual(current_organization(), self.org_b.pk)
                self.assertEqual(current_organization(), self.org_a.pk)
            self.assertIsNone(current_organization())

    def test_api_sees_only_its_organization(self):
        master = make_member(self.org_a, 'master_a', role='MASTER')
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(master).access_token}')
        with app_role():
            response = client.get('/api/properties/')
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual([p['id'] for p in response.data['results']], [str(self.a['property'].public_id)])
            self.assertEqual(client.get(f"/api/properties/{self.b['property'].public_id}/").status_code, 404)
            # Crear sigue funcionando: la fila nueva queda en la corredora del usuario.
            contact = self.contact()
            payload = {'rut': '9.876.543-3', 'name': 'Nueva', 'surname': 'Dueña', **contact,
                       'bank': contact['bank'].pk, 'bank_account_type': contact['bank_account_type'].pk}
            created = client.post('/api/landlords/', payload, format='json')
            self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(Person.objects.get(public_id=created.data['id']).organization_id, self.org_a.pk)

    def test_console_reads_usage_only_through_the_context(self):
        staff = get_user_model().objects.create_user(username='owner@nua.cl', email='owner@nua.cl', password='Cl4ve!segura',
                                                     platform_role=PlatformRole.OWNER)
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {issue_tokens(staff)['access']}")
        with app_role():
            response = client.post(reverse('backoffice:organization-refresh-usage', args=[self.org_a.pk]))
            self.assertEqual(response.status_code, 200, response.data)
            # Fuera de ese contexto, la consola no ve la cartera.
            self.assertIsNone(current_organization())
            self.assertEqual(Property.objects.count(), 0)
        usage = OrganizationUsage.objects.get(organization=self.org_a)
        self.assertEqual((usage.active_properties, usage.current_rentals), (1, 1))


@unittest.skipUnless(connection.vendor == 'postgresql', "La RLS es de PostgreSQL")
@tag('RF02')
class RlsGuardTests(TestCase):
    def _flags(self, table):
        with connection.cursor() as cursor:
            cursor.execute("SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = %s", [table])
            return cursor.fetchone()

    def test_every_model_with_organization_is_protected_or_declared(self):
        """Un modelo nuevo con `organization` entra a la RLS o se declara en OUTSIDE_RLS a propósito."""
        protected = {f'{app}.{name}' for app, name in PORTFOLIO_MODELS + SHARED_CATALOG_MODELS}
        protected |= {f'{app}.Historical{name}' for app, name in PORTFOLIO_MODELS + SHARED_CATALOG_MODELS}
        for model in apps.get_models():
            if not any(f.name == 'organization' and f.is_relation for f in model._meta.fields):
                continue
            label = f'{model._meta.app_label}.{model.__name__}'
            if label in OUTSIDE_RLS:
                continue
            self.assertIn(label, protected, f"{label} tiene corredora pero no está en la RLS ni en OUTSIDE_RLS")
            self.assertEqual(self._flags(model._meta.db_table), (True, True), label)

    def test_app_role_cannot_bypass(self):
        with connection.cursor() as cursor:
            cursor.execute("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'nua_app'")
            self.assertEqual(cursor.fetchone(), (False, False))
            cursor.execute("SELECT tableowner FROM pg_tables WHERE tablename = %s", [Property._meta.db_table])
            self.assertNotEqual(cursor.fetchone()[0], 'nua_app')
