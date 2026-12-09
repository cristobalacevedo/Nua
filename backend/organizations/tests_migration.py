"""
Migración de datos a la "Corredora inicial" (organizations 0002, plan, sección 4.3): se vuelve al
estado anterior, se crean datos con los modelos históricos y se migra hacia adelante.
"""
from datetime import date

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase, tag

BEFORE = [
    ('organizations', '0001_initial'),
    ('accounts', '0003_organizacion_rol_plataforma_rut'),
    ('people', '0004_organizacion'),
    ('properties', '0005_organizacion'),
]
AFTER = [
    ('organizations', '0002_corredora_inicial'),
    ('people', '0005_organizacion_obligatoria'),
    ('properties', '0006_organizacion_obligatoria'),
]


@tag('RF02')
class InitialOrganizationMigrationTests(TransactionTestCase):

    def migrate(self, targets):
        executor = MigrationExecutor(connection)
        executor.loader.build_graph()
        executor.migrate(targets)
        return executor.loader.project_state(targets).apps

    def tearDown(self):
        executor = MigrationExecutor(connection)
        executor.loader.build_graph()
        executor.migrate(executor.loader.graph.leaf_nodes())

    def test_existing_data_moves_to_the_initial_organization(self):
        apps = self.migrate(BEFORE)
        Region, Town = apps.get_model('core', 'Region'), apps.get_model('core', 'Town')
        Bank, Account = apps.get_model('core', 'Bank'), apps.get_model('core', 'BankAccountType')
        User, Person = apps.get_model('accounts', 'User'), apps.get_model('people', 'Person')
        PropertyType, Property = apps.get_model('properties', 'PropertyType'), apps.get_model('properties', 'Property')
        Rental, Payment = apps.get_model('properties', 'Rental'), apps.get_model('properties', 'Payment')

        town = Town.objects.create(name='Ñuñoa', region=Region.objects.create(name='Metropolitana'))
        older_master = User.objects.create(username='primera', role='MASTER', email='primera@ejemplo.cl')
        newer_master = User.objects.create(username='segunda', role='MASTER', email='segunda@ejemplo.cl')
        User.objects.create(username='raiz', role='USER', is_superuser=True, email='raiz@ejemplo.cl')
        common = dict(email='p@ejemplo.cl', phone='1', bank=Bank.objects.create(name='B'),
                      bank_account_type=Account.objects.create(name='Vista'), account_num='1')
        landlord = Person.objects.create(rut='11.111.111-1', name='A', surname='A', type='landlord', **common)
        tenant = Person.objects.create(rut='12.345.678-5', name='T', surname='T', type='tenant', **common)
        house = PropertyType.objects.create(name='Casa')
        prop = Property.objects.create(street_name='Calle', num1='1', town=town, landlord=landlord,
                                       property_type=house, size=50, rol_sii='1-1')
        rental = Rental.objects.create(property=prop, tenant=tenant, price_clp=1, duration_months=1,
                                       start_date=date(2026, 1, 1))
        Payment.objects.create(rental=rental, due_date=date(2026, 1, 1), amount=1)

        apps = self.migrate(AFTER)
        Organization = apps.get_model('organizations', 'Organization')
        org = Organization.objects.get()
        self.assertEqual((org.display_name, org.kind, org.town_id, org.email), ('Corredora inicial', 'legal', town.pk,
                                                                               'primera@ejemplo.cl'))
        User = apps.get_model('accounts', 'User')
        self.assertEqual(set(User.objects.values_list('organization_id', flat=True)), {org.pk})
        roles = dict(User.objects.values_list('username', 'role'))
        self.assertEqual(roles, {'primera': 'MASTER', 'segunda': 'ADMIN', 'raiz': 'USER'})
        for app, model, count in (('people', 'Person', 2), ('properties', 'Property', 1),
                                  ('properties', 'Rental', 1), ('properties', 'Payment', 1)):
            rows = apps.get_model(app, model).objects
            self.assertEqual(rows.count(), count, model)
            self.assertEqual(rows.filter(organization=org).count(), count, model)
        self.assertIsNone(apps.get_model('properties', 'PropertyType').objects.get().organization_id)
        self.assertEqual(older_master.pk, User.objects.get(role='MASTER').pk)
        self.assertNotEqual(newer_master.pk, User.objects.get(role='MASTER').pk)

    def test_without_master_the_oldest_superuser_is_the_titular(self):
        apps = self.migrate(BEFORE)
        Town = apps.get_model('core', 'Town')
        User = apps.get_model('accounts', 'User')
        Town.objects.create(name='Arica')
        User.objects.create(username='usuario', role='USER', email='usuario@ejemplo.cl')
        User.objects.create(username='admin', role='USER', is_superuser=True, email='admin@ejemplo.cl')
        apps = self.migrate(AFTER)
        self.assertEqual(apps.get_model('accounts', 'User').objects.get(role='MASTER').username, 'admin')

    def test_empty_database_creates_no_organization(self):
        self.migrate(BEFORE)
        apps = self.migrate(AFTER)
        self.assertFalse(apps.get_model('organizations', 'Organization').objects.exists())


@tag('RF01')
class EmailAndTitularMigrationTests(TransactionTestCase):
    """accounts 0004: antes de exigir correo único y un titular por corredora (plan, sección 4.2)."""

    BEFORE = [('accounts', '0003_organizacion_rol_plataforma_rut'), ('organizations', '0002_corredora_inicial')]
    AFTER = [('accounts', '0005_correo_unico_y_titular')]

    def executor(self):
        executor = MigrationExecutor(connection)
        executor.loader.build_graph()
        return executor

    def migrate(self, targets):
        executor = self.executor()
        executor.migrate(targets)
        return executor.loader.project_state(targets).apps

    def tearDown(self):
        executor = self.executor()
        executor.migrate(executor.loader.graph.leaf_nodes())

    def test_stops_and_lists_accounts_without_email_or_with_repeated_emails(self):
        apps = self.migrate(self.BEFORE)
        User = apps.get_model('accounts', 'User')
        User.objects.create(username='sin_correo', email='')
        User.objects.create(username='ana', email='Ana@ejemplo.cl')
        User.objects.create(username='ana2', email='ana@ejemplo.cl')
        with self.assertRaisesMessage(RuntimeError, 'sin correo: sin_correo; ana@ejemplo.cl repetido en: ana, ana2'):
            self.migrate(self.AFTER)
        User.objects.all().delete()  # para que tearDown pueda volver al estado final

    def test_keeps_the_oldest_master_as_titular(self):
        apps = self.migrate(self.BEFORE)
        Organization = apps.get_model('organizations', 'Organization')
        Town, User = apps.get_model('core', 'Town'), apps.get_model('accounts', 'User')
        org = Organization.objects.create(kind='legal', rut='76.000.000-0', display_name='X', legal_name='X SpA',
                                          business_activity='Corretaje', legal_representative_name='X',
                                          legal_representative_rut='76.000.000-0', street='C', street_number='1',
                                          town=Town.objects.create(name='Arica'))
        User.objects.create(username='primera', email='primera@ejemplo.cl', role='MASTER', organization=org)
        User.objects.create(username='segunda', email='segunda@ejemplo.cl', role='MASTER', organization=org)
        apps = self.migrate(self.AFTER)
        roles = dict(apps.get_model('accounts', 'User').objects.values_list('username', 'role'))
        self.assertEqual(roles, {'primera': 'MASTER', 'segunda': 'ADMIN'})


class PlansMigrationTests(TransactionTestCase):
    """organizations 0005: planes iniciales y una suscripción al día para cada corredora existente (plan, 4.6)."""

    BEFORE = [('organizations', '0004_planes_y_suscripciones')]
    AFTER = [('organizations', '0005_planes_iniciales')]

    def executor(self):
        executor = MigrationExecutor(connection)
        executor.loader.build_graph()
        return executor

    def migrate(self, targets):
        executor = self.executor()
        executor.migrate(targets)
        return executor.loader.project_state(targets).apps

    def tearDown(self):
        executor = self.executor()
        executor.migrate(executor.loader.graph.leaf_nodes())

    def test_existing_organizations_get_the_widest_plan_of_their_kind(self):
        apps = self.migrate(self.BEFORE)
        Organization, Town = apps.get_model('organizations', 'Organization'), apps.get_model('core', 'Town')
        town = Town.objects.create(name='Arica')
        Organization.objects.create(kind='legal', rut='76.000.000-0', display_name='Jurídica', legal_name='J SpA',
                                    business_activity='Corretaje', legal_representative_name='J',
                                    legal_representative_rut='76.000.000-0', street='C', street_number='1', town=town)
        Organization.objects.create(kind='natural', rut='13.456.789-9', display_name='Natural', first_names='M',
                                    last_names='T', street='C', street_number='2', town=town)
        apps = self.migrate(self.AFTER)
        Subscription = apps.get_model('organizations', 'Subscription')
        plans = dict(Subscription.objects.values_list('organization__display_name', 'plan__code'))
        self.assertEqual(plans, {'Jurídica': 'corredora-pro', 'Natural': 'independiente-plus'})
        self.assertEqual(set(Subscription.objects.values_list('status', flat=True)), {'active'})
