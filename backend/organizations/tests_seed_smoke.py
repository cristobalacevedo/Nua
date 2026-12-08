"""
`manage.py seed_smoke`: la corredora de humo (anexos/plan-pruebas-automatizadas.md, sección 6.3).
"""
import shutil
import tempfile
from io import StringIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.management import CommandError, call_command
from django.test import TestCase, override_settings, tag
from django.utils import timezone

from core.models import Bank, BankAccountType, Region, Town
from organizations.management.commands.seed_smoke import DEFAULT_PASSWORD, DURATION_MONTHS, EMAIL, NAME
from organizations.models import Organization, Subscription
from properties.models import Payment, PropertyImage, PropertyType, Rental

from .testing import make_member, make_organization

STRONG = 'Humo-de-prueba-2026'


def run(*args):
    out = StringIO()
    call_command('seed_smoke', *args, stdout=out)
    return out.getvalue()


def login(client, password):
    return client.post('/api/auth/login/', {'email': EMAIL, 'password': password}, content_type='application/json')


@tag('integration')
@override_settings(DEBUG=True)
class SeedSmokeTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        region = Region.objects.create(name='Región Metropolitana de Santiago')
        Town.objects.create(name='Providencia', region=region)
        Bank.objects.create(name='Banco de prueba')
        BankAccountType.objects.create(name='Cuenta corriente')
        PropertyType.objects.create(name='Departamento')

    def setUp(self):
        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, ignore_errors=True)
        settings = override_settings(MEDIA_ROOT=media)
        settings.enable()
        self.addCleanup(settings.disable)
        uf = mock.patch('core.uf_utils.get_uf_value', return_value=40000.0)
        uf.start()
        self.addCleanup(uf.stop)

    def test_creates_the_account_and_a_minimal_portfolio(self):
        self.assertIn('creada', run())
        organization = Organization.objects.get(display_name=NAME)
        # Sin suscripción: sin límites de plan y con Riesgo.
        self.assertFalse(Subscription.objects.filter(organization=organization).exists())
        user = get_user_model().objects.get(email=EMAIL)
        self.assertEqual((user.role, user.organization_id), ('MASTER', organization.pk))

        rental = Rental.objects.get(organization=organization)
        self.assertEqual(rental.status_on(timezone.localdate()), 'current')
        self.assertFalse(rental.property.available)
        self.assertEqual(rental.payments.count(), DURATION_MONTHS)
        self.assertEqual(rental.payments.exclude(payment_date=None).count(), 1)
        self.assertEqual(PropertyImage.objects.filter(organization=organization).count(), 1)

        # Lo que leen los chequeos del humo responde con la cuenta.
        response = login(self.client, DEFAULT_PASSWORD)
        self.assertEqual(response.status_code, 200)
        auth = {'HTTP_AUTHORIZATION': f"Bearer {response.json()['access']}"}
        month = timezone.localdate().strftime('%Y-%m')
        for path in ('/api/users/me/', '/api/dashboard-stats/', '/api/rentals/', f'/api/payments/?month={month}',
                     '/api/properties/', '/api/property-images/'):
            self.assertEqual(self.client.get(path, **auth).status_code, 200, path)
        rentals = self.client.get('/api/rentals/', **auth).json()
        self.assertEqual(rentals['count'], 1)

    def test_running_again_only_changes_the_password(self):
        run()
        run('--password', STRONG)
        self.assertEqual(Organization.objects.filter(display_name=NAME).count(), 1)
        self.assertEqual(Rental.objects.filter(organization__display_name=NAME).count(), 1)
        self.assertEqual(Payment.objects.filter(organization__display_name=NAME).count(), DURATION_MONTHS)
        self.assertEqual(login(self.client, STRONG).status_code, 200)
        self.assertEqual(login(self.client, DEFAULT_PASSWORD).status_code, 401)

    def test_reactivates_a_deactivated_account(self):
        run()
        get_user_model().objects.filter(email=EMAIL).update(is_active=False)
        run()
        self.assertEqual(login(self.client, DEFAULT_PASSWORD).status_code, 200)

    def test_does_not_take_over_an_account_of_another_organization(self):
        make_member(make_organization('Otra corredora'), 'humo', email=EMAIL)
        with self.assertRaisesMessage(CommandError, 'ya existe en otra corredora'):
            run()
        self.assertFalse(Organization.objects.filter(display_name=NAME).exists())

    def test_needs_the_catalogs(self):
        with mock.patch.object(Town.objects, 'exists', return_value=False), \
                self.assertRaisesMessage(CommandError, 'seed_core_data.py'):
            run()

    @override_settings(DEBUG=False)
    def test_without_debug_it_needs_allow_prod_and_a_password(self):
        with self.assertRaisesMessage(CommandError, '--allow-prod'):
            run('--password', STRONG)
        with self.assertRaisesMessage(CommandError, 'obligatoria'):
            run('--allow-prod', '--password', '')
        self.assertFalse(Organization.objects.filter(display_name=NAME).exists())

    @override_settings(DEBUG=False)
    def test_without_debug_the_password_must_pass_the_validators(self):
        with self.assertRaisesMessage(CommandError, 'validadores'):
            run('--allow-prod', '--password', '123')
        # Todo o nada: la corredora no quedó a medias.
        self.assertFalse(Organization.objects.filter(display_name=NAME).exists())
        run('--allow-prod', '--password', STRONG)
        self.assertEqual(login(self.client, STRONG).status_code, 200)
