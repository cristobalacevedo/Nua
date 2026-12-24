"""
Comandos de manage.py y migraciones (anexos/plan-pruebas-automatizadas.md, sección 5.1, puntos 4 y 5).

- `subscription`: cada acción y cada error (corredora inexistente, sin suscripción, fecha mala, plan
  inexistente, transición inválida), buscando la corredora por id o por RUT en cualquier formato.
- `db_app_role`: da ingreso a `nua_app` sin saltarse la RLS y repetirlo no cambia nada.
- Migraciones: la última de cada app se deshace y se rehace, y al final la RLS y los permisos de `nua_app`
  siguen en su lugar.
"""
import os
from datetime import timedelta
from io import StringIO
from unittest import mock

from django.core.management import CommandError, call_command
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TestCase, TransactionTestCase, tag
from django.utils import timezone

from organizations.models import Subscription
from organizations.rls import APP_ROLE, PORTFOLIO_MODELS
from organizations.testing import make_organization, make_plan, subscribe


def run(*args):
    out = StringIO()
    call_command('subscription', *args, stdout=out)
    return out.getvalue()


@tag('integration')
class SubscriptionCommandTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = make_organization('Corredora del comando')
        cls.plan = make_plan(kind=cls.org.kind, name='Plan Corredora', max_properties=50, max_users=5,
                             max_storage_mb=1024)
        cls.other_plan = make_plan(kind=cls.org.kind, code='plan-otro', name='Plan Otro')

    def status(self):
        return Subscription.objects.get(organization=self.org).status

    def test_show_without_and_with_subscription(self):
        self.assertIn('sin suscripción', run(str(self.org.pk), 'show'))
        subscribe(self.org, self.plan, status='trial')
        out = run(self.org.rut.replace('.', ''), 'show')  # el RUT sin puntos también sirve
        self.assertIn('plan Plan Corredora · trial', out)
        self.assertIn('prueba hasta', out)
        self.assertIn('50 propiedades, 5 usuarios, 1024 MB', out)

    def test_every_action(self):
        subscribe(self.org, self.plan, status='trial')
        until = (timezone.localdate() + timedelta(days=20)).isoformat()
        steps = [
            (['extend-trial', '--until', until], 'trial'),
            (['mark-paid', '--next-billing', until], 'active'),
            (['mark-past-due'], 'past_due'),
            (['suspend', '--reason', 'Impago'], 'suspended'),
            (['reactivate'], 'active'),
            (['change-plan', '--plan', 'plan-otro'], 'active'),
            (['cancel', '--reason', 'Cierre'], 'cancelled'),
        ]
        for args, expected in steps:
            with self.subTest(args=args):
                out = run(str(self.org.pk), *args)
                self.assertEqual(self.status(), expected)
                self.assertIn(self.org.display_name, out)
        self.assertEqual(Subscription.objects.get(organization=self.org).plan, self.other_plan)

    def test_errors_are_explained_without_changing_anything(self):
        subscribe(self.org, self.plan, status='active')
        cases = [
            (['99999', 'show'], 'No existe la corredora'),
            (['11.111.111-1', 'show'], 'No existe la corredora'),
            ([str(self.org.pk), 'extend-trial', '--until', '2026-02-30'], 'fecha AAAA-MM-DD'),
            ([str(self.org.pk), 'mark-paid', '--next-billing', 'mañana'], 'fecha AAAA-MM-DD'),
            ([str(self.org.pk), 'change-plan', '--plan', 'no-existe'], 'No existe el plan'),
            ([str(self.org.pk), 'suspend'], 'motivo'),
            ([str(self.org.pk), 'extend-trial', '--until', timezone.localdate().isoformat()], 'Solo se extiende'),
            ([str(self.org.pk), 'reactivate'], 'no puede pasar'),
        ]
        for args, message in cases:
            with self.subTest(args=args), self.assertRaisesMessage(CommandError, message):
                run(*args)
        self.assertEqual(self.status(), 'active')

    def test_an_organization_without_subscription_only_shows(self):
        with self.assertRaisesMessage(CommandError, 'no tiene suscripción'):
            run(str(self.org.pk), 'suspend', '--reason', 'x')

    def test_a_limit_of_zero_is_shown_as_zero_not_as_unlimited(self):
        subscribe(self.org, self.plan, status='active')
        self.org.max_properties = 0
        self.org.save()
        self.assertIn('Límites: 0 propiedades', run(str(self.org.pk), 'show'))


@tag('integration', 'RF02')
class AppRoleCommandTests(TestCase):
    # La misma clave que ya tiene el rol en el servidor de desarrollo (si no, una del CI): el rol es del
    # clúster de PostgreSQL y cambiarle la clave aquí cortaría el backend que corre al lado.
    PASSWORD = os.environ.get('DB_APP_PASSWORD') or 'clave-del-ci-para-nua-app'

    def role(self):
        with connection.cursor() as cursor:
            cursor.execute('SELECT rolcanlogin, rolbypassrls, rolsuper FROM pg_roles WHERE rolname = %s', [APP_ROLE])
            return cursor.fetchone()

    def test_gives_login_without_bypassing_the_rls_and_can_be_repeated(self):
        with mock.patch.dict(os.environ, {'DB_APP_PASSWORD': self.PASSWORD}):
            for _ in range(2):
                out = StringIO()
                call_command('db_app_role', stdout=out)
                self.assertIn('sujeto a la RLS', out.getvalue())
        self.assertEqual(self.role(), (True, False, False))

    def test_a_short_password_is_refused(self):
        for value in ('', 'corta'):
            with self.subTest(value=value), mock.patch.dict(os.environ, {'DB_APP_PASSWORD': value}), \
                    self.assertRaisesMessage(CommandError, 'al menos 12 caracteres'):
                call_command('db_app_role', stdout=StringIO())


LOCAL_APPS = ('accounts', 'backoffice', 'core', 'organizations', 'people', 'properties', 'reconciliation', 'documents', 'notices')


@tag('integration', 'RF11')
class MigrationRoundTripTests(TransactionTestCase):
    def executor(self):
        executor = MigrationExecutor(connection)
        executor.loader.build_graph()
        return executor

    def tearDown(self):
        executor = self.executor()
        executor.migrate(executor.loader.graph.leaf_nodes())

    def test_the_last_migration_of_each_app_goes_back_and_forth(self):
        leaves = {app: name for app, name in self.executor().loader.graph.leaf_nodes() if app in LOCAL_APPS}
        for app, name in sorted(leaves.items()):
            with self.subTest(app=app, migration=name):
                executor = self.executor()
                parents = [p for p in executor.loader.graph.node_map[(app, name)].parents if p.key[0] == app]
                target = parents[0].key if parents else (app, None)
                executor.migrate([target])
                executor = self.executor()
                executor.migrate(executor.loader.graph.leaf_nodes())
        self.assertRlsAndGrantsInPlace()

    def assertRlsAndGrantsInPlace(self):
        from django.apps import apps

        with connection.cursor() as cursor:
            for app_label, model_name in PORTFOLIO_MODELS:
                table = apps.get_model(app_label, model_name)._meta.db_table
                cursor.execute('SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = %s', [table])
                self.assertEqual(cursor.fetchone(), (True, True), f'RLS en {table}')
                cursor.execute('SELECT count(*) FROM pg_policies WHERE tablename = %s', [table])
                self.assertGreater(cursor.fetchone()[0], 0, f'política en {table}')
            for model in (apps.get_model('core', 'UFValue'), apps.get_model('properties', 'Property'),
                          apps.get_model('people', 'Person')):
                cursor.execute("SELECT has_table_privilege(%s, %s, 'SELECT, INSERT, UPDATE')",
                               [APP_ROLE, model._meta.db_table])
                self.assertTrue(cursor.fetchone()[0], f'{APP_ROLE} sobre {model._meta.db_table}')


@tag('integration')
class SeedIsIdempotentTests(TestCase):
    """seed_core_data.py dos veces seguidas: sin errores ni duplicados (se corre tras cada `docker compose up`)."""

    def test_running_the_seed_twice_changes_nothing_the_second_time(self):
        from contextlib import redirect_stdout

        import seed_core_data
        from core.models import Bank, Region, Town
        from django.contrib.auth import get_user_model
        from organizations.models import Organization
        from properties.models import PropertyType

        def counts():
            return {model.__name__: model.objects.count()
                    for model in (Region, Town, Bank, PropertyType, Organization, get_user_model())}

        with redirect_stdout(StringIO()):
            seed_core_data.seed_all()
            first = counts()
            seed_core_data.seed_all()
        self.assertEqual(counts(), first)
        self.assertGreater(first['Town'], 300)
        self.assertEqual(first['Organization'], 3)
