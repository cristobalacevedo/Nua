"""
`manage.py e2e_setup`: la corredora propia de cada corrida de los e2e (anexos/plan-pruebas-automatizadas.md, 8.1).
"""
import json
from io import StringIO
from unittest import mock

from dateutil.relativedelta import relativedelta
from django.contrib.auth import get_user_model
from django.core.management import CommandError, call_command
from django.test import TestCase, override_settings, tag
from django.utils import timezone

from core.models import Bank, BankAccountType, Region, Town
from organizations.management.commands.e2e_setup import ALL_NAMES, NAME_A, NAME_B, PLANS
from organizations.models import Organization, Plan, SubscriptionStatus
from organizations.subscriptions import TRIAL_EXPIRED
from people.models import Person
from properties.models import Expense, Payment, Property, PropertyType, Rental

from .testing import make_member


def run(*args):
    out = StringIO()
    call_command('e2e_setup', *args, stdout=out)
    return out.getvalue()


@tag('regression', 'DEF-23')
@tag('integration')
@override_settings(DEBUG=True)
class E2ESetupTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        region = Region.objects.create(name='Región Metropolitana de Santiago')
        Town.objects.create(name='Providencia', region=region)
        Bank.objects.create(name='Banco de prueba')
        BankAccountType.objects.create(name='Cuenta corriente')
        PropertyType.objects.create(name='Departamento')

    def setUp(self):
        uf = mock.patch('core.uf_utils.get_uf_value', return_value=40000.0)
        uf.start()
        self.addCleanup(uf.stop)

    def test_refuses_to_run_without_debug(self):
        with override_settings(DEBUG=False), self.assertRaisesMessage(CommandError, 'solo corre con DEBUG'):
            run('--json')
        self.assertFalse(Organization.objects.filter(display_name=NAME_A).exists())

    def test_creates_an_account_per_role_that_can_log_in(self):
        data = json.loads(run('--json'))
        self.assertEqual(set(data['users']), {'titular', 'administrador', 'supervisor', 'corredor', 'invitado'})
        organization = Organization.objects.get(display_name=NAME_A)
        roles = dict(get_user_model().objects.filter(organization=organization).values_list('email', 'role'))
        self.assertEqual(roles[data['users']['titular']], 'MASTER')
        self.assertEqual(roles[data['users']['invitado']], 'GUEST')
        for email in [*data['users'].values(), data['other']['email']]:
            response = self.client.post('/api/auth/login/', {'email': email, 'password': data['password']},
                                        content_type='application/json')
            self.assertEqual(response.status_code, 200, email)
        # Sin suscripción: acceso completo y sin límites de plan.
        self.assertFalse(hasattr(organization, 'subscription'))

    def test_portfolio_is_deterministic_and_relative_to_today(self):
        data = json.loads(run('--json'))
        organization = Organization.objects.get(display_name=NAME_A)
        self.assertEqual(Person.objects.filter(organization=organization).count(), 4)
        self.assertEqual(Property.objects.filter(organization=organization).count(), 3)
        rental = Rental.objects.get(public_id=data['portfolio']['rental'])
        self.assertEqual(rental.start_date.day, 1)
        payments = Payment.objects.filter(rental=rental).order_by('due_date')
        self.assertEqual(payments.count(), 12)
        self.assertEqual([p.payment_date is not None for p in payments[:3]], [True, True, False])
        self.assertLess(payments[2].due_date, timezone.localdate())  # la tercera cuota está atrasada
        assigned = Property.objects.get(public_id=data['portfolio']['properties']['assigned'])
        self.assertEqual(assigned.agent.email, data['users']['corredor'])
        self.assertFalse(Property.objects.get(public_id=data['portfolio']['properties']['rented']).available)
        self.assertEqual(Expense.objects.filter(organization=organization).count(), 1)
        # El registro de la otra corredora existe y no es de esta.
        other = Property.objects.get(public_id=data['other']['property'])
        self.assertEqual(other.organization.display_name, NAME_B)

    def test_each_run_replaces_the_previous_one_with_everything_the_tests_added(self):
        first = json.loads(run('--json'))
        organization = Organization.objects.get(display_name=NAME_A)
        make_member(organization, 'agregado-por-un-e2e', role='USER', email='agregado@ejemplo.cl')

        second = json.loads(run('--json'))
        self.assertNotEqual(first['organization']['id'], second['organization']['id'])
        self.assertEqual(Organization.objects.filter(display_name__in=(NAME_A, NAME_B)).count(), 2)
        self.assertFalse(get_user_model().objects.filter(email='agregado@ejemplo.cl').exists())
        self.assertFalse(Rental.objects.filter(public_id=first['portfolio']['rental']).exists())

    def test_cleanup_only_leaves_nothing(self):
        run('--json')
        self.assertIn(f'borradas: {len(ALL_NAMES)}', run('--cleanup-only'))
        self.assertFalse(Organization.objects.filter(display_name__in=ALL_NAMES).exists())
        self.assertFalse(get_user_model().objects.filter(email__iendswith='@e2e.nua.cl').exists())
        self.assertFalse(Plan.objects.filter(code__in=PLANS).exists())

    def test_scenarios_have_the_subscription_plan_and_access_each_test_needs(self):
        data = json.loads(run('--json'))
        today = timezone.localdate()
        by_key = {key: Organization.objects.get(public_id=scenario['id']) for key, scenario in data['scenarios'].items()}
        self.assertEqual(by_key['suspendida'].subscription.status, SubscriptionStatus.SUSPENDED)
        self.assertEqual(by_key['vencida'].subscription.effective_status(today), TRIAL_EXPIRED)
        self.assertEqual(by_key['morosa'].subscription.status, SubscriptionStatus.PAST_DUE)
        self.assertEqual(by_key['cancelada'].subscription.status, SubscriptionStatus.CANCELLED)
        # Persona natural sin Riesgo y con el cupo de propiedades lleno.
        natural = by_key['independiente']
        self.assertTrue(natural.is_natural)
        self.assertFalse(natural.plan.includes_risk)
        self.assertEqual(Property.objects.filter(organization=natural).count(), natural.property_limit)
        self.assertEqual(by_key['asignada'].property_access, 'assigned')
        self.assertFalse(hasattr(by_key['resumen'], 'subscription'))

        # La cancelada no entra; la suspendida sí (en solo lectura).
        def login(email):
            return self.client.post('/api/auth/login/', {'email': email, 'password': data['password']},
                                    content_type='application/json')
        self.assertEqual(login(data['scenarios']['cancelada']['users']['titular']).status_code, 403)
        self.assertEqual(login(data['scenarios']['suspendida']['users']['titular']).status_code, 200)
        # La cuenta del staff no entra a la app.
        self.assertEqual(login(data['staff']).json()['code'], 'staff_account')

    def test_summary_scenario_has_known_figures(self):
        data = json.loads(run('--json'))
        organization = Organization.objects.get(public_id=data['scenarios']['resumen']['id'])
        month_start = timezone.localdate().replace(day=1)
        due = Payment.objects.filter(organization=organization, due_date__gte=month_start,
                                     due_date__lt=month_start + relativedelta(months=1))
        self.assertEqual(sum(p.amount for p in due), 800_000)
        self.assertEqual(sum(p.amount for p in due if p.payment_date), 500_000)
        # Solo la cuota del mes del contrato pagado lleva fecha del día 1; las anteriores, la de su vencimiento.
        paid = Payment.objects.filter(rental__public_id=data['scenarios']['resumen']['rentals']['paid'],
                                      payment_date__isnull=False).order_by('due_date')
        self.assertEqual([p.payment_date == month_start for p in paid], [False, False, True])

    def test_the_activation_link_works_once(self):
        data = json.loads(run('--json'))
        uid, token = data['activation'].split('.', 1)
        check = self.client.post('/api/auth/activate/check/', {'uid': uid, 'token': token},
                                 content_type='application/json')
        self.assertEqual(check.status_code, 200)
        self.assertEqual(check.json()['email'], data['accounts']['pendiente'])
        self.assertFalse(get_user_model().objects.get(email=data['accounts']['pendiente']).has_usable_password())

    def test_without_catalogs_it_asks_for_the_seed(self):
        Town.objects.all().delete()
        with self.assertRaisesMessage(CommandError, 'seed_core_data.py'):
            run('--json')
