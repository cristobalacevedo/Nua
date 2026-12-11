"""
Pruebas unitarias de planes, suscripciones y visibilidad (anexos/plan-pruebas-automatizadas.md, sección 4.1):
la matriz completa de estado × transición, el acceso por estado, el límite efectivo (ajuste de Nua, plan o
persona natural) y quién ve toda la cartera. Las tablas esperadas están escritas aparte del código a propósito.
"""
from datetime import date, timedelta
from types import SimpleNamespace
from unittest import mock

from django.test import SimpleTestCase, TestCase, tag
from django.utils import timezone

from organizations import subscriptions as subs
from organizations.models import TRIAL_EXPIRED, Organization, OrganizationKind, Plan, PropertyAccess, Subscription
from organizations.plans import format_storage
from organizations.scoping import sees_all_properties
from organizations.testing import make_organization, make_plan, subscribe

STATES = ['trial', 'active', 'past_due', 'suspended', 'cancelled']

# Acción → estados desde los que se permite (resultado esperado entre paréntesis en el nombre).
TRANSITIONS = {
    'mark_paid (active)': {'trial', 'past_due', 'suspended'},
    'mark_past_due (past_due)': {'active'},
    'suspend (suspended)': {'trial', 'active', 'past_due'},
    'reactivate (active)': {'trial', 'past_due', 'suspended'},
    'cancel (cancelled)': {'trial', 'active', 'past_due', 'suspended'},
    'extend_trial': {'trial'},
    'change_plan': {'trial', 'active', 'past_due', 'suspended'},
}


@tag('integration')
class SubscriptionTransitionMatrixTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.plan = make_plan(includes_risk=True)
        cls.other_plan = make_plan(includes_risk=False)

    def run_action(self, organization, action):
        later = timezone.localdate() + timedelta(days=10)
        return {
            'mark_paid (active)': lambda: subs.mark_paid(organization, 'pago'),
            'mark_past_due (past_due)': lambda: subs.mark_past_due(organization, 'atraso'),
            'suspend (suspended)': lambda: subs.suspend(organization, 'suspensión'),
            'reactivate (active)': lambda: subs.reactivate(organization, 'reactivación'),
            'cancel (cancelled)': lambda: subs.cancel(organization, 'cierre'),
            'extend_trial': lambda: subs.extend_trial(organization, later, 'más días'),
            'change_plan': lambda: subs.change_plan(organization, self.other_plan, 'cambio'),
        }[action]()

    def test_every_state_and_action(self):
        for state in STATES:
            for action, allowed_from in TRANSITIONS.items():
                with self.subTest(state=state, action=action):
                    organization = make_organization(f'{state} {action}')
                    subscribe(organization, self.plan, status=state)
                    if state in allowed_from:
                        result = self.run_action(organization, action)
                        if '(' in action:
                            self.assertEqual(result.status, action.split('(')[1].rstrip(')'))
                        else:
                            self.assertEqual(result.status, state)  # extender y cambiar de plan no mueven el estado
                    else:
                        with self.assertRaises(subs.InvalidTransition):
                            self.run_action(organization, action)
                        self.assertEqual(Subscription.objects.get(organization=organization).status, state)

    def test_the_allowed_table_matches_the_documented_one(self):
        """ALLOWED (subscriptions.py) y la tabla de su docstring dicen lo mismo que esta matriz."""
        for state in STATES:
            targets = {a.split('(')[1].rstrip(')') for a, froms in TRANSITIONS.items() if '(' in a and state in froms}
            self.assertEqual({str(t) for t in subs.ALLOWED[state]}, targets, state)

    def test_suspend_and_cancel_need_a_reason(self):
        organization = make_organization('Sin motivo')
        subscribe(organization, self.plan, status='active')
        for action in (subs.suspend, subs.cancel):
            with self.subTest(action=action.__name__), self.assertRaisesMessage(ValueError, 'motivo'):
                action(organization, '   ')
        self.assertEqual(Subscription.objects.get(organization=organization).status, 'active')

    def test_a_trial_is_not_extended_into_the_past_nor_a_plan_changed_to_another_kind(self):
        organization = make_organization('Prueba')
        subscribe(organization, self.plan, status='trial')
        with self.assertRaisesMessage(ValueError, 'no puede ser pasada'):
            subs.extend_trial(organization, timezone.localdate() - timedelta(days=1))
        with self.assertRaisesMessage(ValueError, 'otro tipo de corredora'):
            subs.change_plan(organization, make_plan(kind=OrganizationKind.NATURAL))


@tag('unit')
class AccessByStatusTests(SimpleTestCase):
    def test_access_for_each_status(self):
        table = {None: 'full', 'trial': 'full', 'active': 'full', 'past_due': 'full', 'suspended': 'read_only',
                 TRIAL_EXPIRED: 'read_only', 'cancelled': 'none'}
        for status, expected in table.items():
            with self.subTest(status=status):
                self.assertEqual(subs.access_for_status(status), expected)

    def test_a_trial_expires_the_day_after_its_end(self):
        end = date(2026, 12, 10)
        trial = Subscription(status='trial', trial_ends_at=end)
        self.assertEqual(trial.effective_status(end), 'trial')
        self.assertEqual(trial.effective_status(end + timedelta(days=1)), TRIAL_EXPIRED)
        self.assertEqual(Subscription(status='trial', trial_ends_at=None).effective_status(end), 'trial')
        # Solo una prueba vence: las demás conservan su estado aunque tengan una fecha vieja.
        self.assertEqual(Subscription(status='active', trial_ends_at=end).effective_status(end + timedelta(days=99)),
                         'active')


def organization_with(plan=None, kind=OrganizationKind.LEGAL, **adjustments):
    organization = Organization(kind=kind, **adjustments)
    patcher = mock.patch.object(Organization, 'plan', new_callable=mock.PropertyMock, return_value=plan)
    return organization, patcher


@tag('unit')
class EffectiveLimitTests(SimpleTestCase):
    def test_limits_come_from_the_adjustment_by_nua_or_else_from_the_plan(self):
        plan = Plan(max_properties=50, max_users=5, max_storage_mb=1024)
        cases = [
            # (ajustes de Nua, plan, esperado: propiedades, usuarios, almacenamiento)
            ({}, plan, (50, 5, 1024)),
            ({}, None, (None, None, None)),
            ({'max_properties': 80, 'max_users': 2, 'max_storage_mb': 10}, plan, (80, 2, 10)),
            ({'max_properties': 0}, plan, (0, 5, 1024)),
            ({'max_users': 9}, None, (None, 9, None)),
            ({}, Plan(max_properties=None, max_users=None, max_storage_mb=None), (None, None, None)),
        ]
        for adjustments, plan_, expected in cases:
            organization, patcher = organization_with(plan_, **adjustments)
            with self.subTest(adjustments=adjustments, plan=bool(plan_)), patcher:
                self.assertEqual((organization.property_limit, organization.user_limit, organization.storage_limit_mb),
                                 expected)

    def test_a_natural_person_always_has_one_user(self):
        for plan in (None, Plan(max_users=10)):
            organization, patcher = organization_with(plan, kind=OrganizationKind.NATURAL, max_users=7)
            with self.subTest(plan=bool(plan)), patcher:
                self.assertEqual(organization.user_limit, 1)

    def test_storage_is_written_like_the_mockup(self):
        mb = 1024 * 1024
        cases = [(0, '0 MB'), (int(0.5 * mb), '0,5 MB'), (int(9.95 * mb), '9,9 MB'), (10 * mb, '10 MB'),
                 (850 * mb, '850 MB'), (1024 * mb, '1 GB'), (int(1.98 * 1024 * mb), '1,98 GB'), (2048 * mb, '2 GB')]
        for num_bytes, expected in cases:
            with self.subTest(num_bytes=num_bytes):
                self.assertEqual(format_storage(num_bytes), expected)


@tag('unit', 'RF01')
class SeesAllPropertiesTests(SimpleTestCase):
    def test_only_a_broker_in_assigned_mode_sees_just_his_part(self):
        legal_assigned = SimpleNamespace(restricts_properties=True)
        legal_all = SimpleNamespace(restricts_properties=False)
        for role in ('MASTER', 'ADMIN', 'SUPERUSER', 'USER', 'GUEST'):
            for organization, mode in ((legal_assigned, PropertyAccess.ASSIGNED), (legal_all, PropertyAccess.ALL)):
                actor = SimpleNamespace(is_authenticated=True, is_superuser=False, role=role, organization=organization)
                with self.subTest(role=role, mode=mode):
                    self.assertEqual(sees_all_properties(actor), not (role == 'USER' and mode == PropertyAccess.ASSIGNED))
        superuser = SimpleNamespace(is_authenticated=True, is_superuser=True, role='USER', organization=legal_assigned)
        self.assertTrue(sees_all_properties(superuser))
        no_org = SimpleNamespace(is_authenticated=True, is_superuser=False, role='USER', organization=None)
        self.assertTrue(sees_all_properties(no_org))

    def test_assigned_mode_only_restricts_legal_organizations(self):
        for kind, expected in ((OrganizationKind.LEGAL, True), (OrganizationKind.NATURAL, False)):
            with self.subTest(kind=kind):
                self.assertEqual(Organization(kind=kind, property_access=PropertyAccess.ASSIGNED).restricts_properties,
                                 expected)
        self.assertFalse(Organization(kind=OrganizationKind.LEGAL, property_access=PropertyAccess.ALL).restricts_properties)


@tag('unit')
class RLSOutsidePostgresTests(SimpleTestCase):
    """Fuera de PostgreSQL (p. ej. una herramienta con SQLite) la RLS no hace nada y no falla."""

    def test_setting_and_reading_the_organization_is_a_no_op(self):
        from organizations import rls

        with mock.patch.object(rls, 'connection', SimpleNamespace(vendor='sqlite')):
            self.assertIsNone(rls.set_current_organization(7))
            self.assertIsNone(rls.current_organization())


@tag('unit', 'RF02')
class PortfolioPolicyMigrationTests(SimpleTestCase):
    """Las migraciones de una tabla nueva de la cartera (p. ej. la conciliación, RF07) activan y quitan su RLS."""

    @staticmethod
    def editor(vendor):
        executed = []
        return SimpleNamespace(connection=SimpleNamespace(vendor=vendor), execute=executed.append), executed

    def test_enable_forces_the_policy_and_disable_removes_it(self):
        from organizations import rls

        editor, executed = self.editor('postgresql')
        rls.enable_portfolio_rls(editor, ['tabla_nueva'])
        self.assertEqual(executed[:2], ['ALTER TABLE tabla_nueva ENABLE ROW LEVEL SECURITY',
                                        'ALTER TABLE tabla_nueva FORCE ROW LEVEL SECURITY'])
        self.assertIn('CREATE POLICY organization_isolation ON tabla_nueva', executed[2])
        self.assertIn("current_setting('app.organization_id', true)", executed[2])
        self.assertIn('WITH CHECK', executed[2])
        executed.clear()
        rls.disable_portfolio_rls(editor, ['tabla_nueva'])
        self.assertEqual(executed, ['DROP POLICY IF EXISTS organization_isolation ON tabla_nueva',
                                    'ALTER TABLE tabla_nueva NO FORCE ROW LEVEL SECURITY',
                                    'ALTER TABLE tabla_nueva DISABLE ROW LEVEL SECURITY'])

    def test_other_engines_are_left_alone(self):
        from organizations import rls

        editor, executed = self.editor('sqlite')
        rls.enable_portfolio_rls(editor, ['tabla_nueva'])
        rls.disable_portfolio_rls(editor, ['tabla_nueva'])
        self.assertEqual(executed, [])


# Lo que las pruebas de mutación (mutmut, fase P6) encontraron sin probar en las reglas de la suscripción y del plan:
# los mensajes, los motivos por defecto, la fecha de término de la prueba y los bordes de los límites.

@tag('integration', 'RF01')
class SubscriptionRuleTests(TestCase):
    def setUp(self):
        self.organization = make_organization('Corredora de reglas')
        self.plan = make_plan()

    def test_a_trial_lasts_thirty_days_and_starts_now(self):
        self.assertEqual(subs.DEFAULT_TRIAL_DAYS, 30)
        subscription = subs.start_subscription(self.organization, self.plan)
        self.assertEqual(subscription.trial_ends_at, timezone.localdate() + timedelta(days=30))
        self.assertIsNotNone(subscription.status_changed_at)
        other = make_organization('Corredora al día')
        self.assertIsNone(subs.start_subscription(other, make_plan(), status='active').trial_ends_at)

    def test_a_plan_for_the_other_kind_of_organization_is_rejected(self):
        natural_plan = make_plan(kind=OrganizationKind.NATURAL)
        with self.assertRaisesMessage(ValueError, 'El plan es para otro tipo de corredora.'):
            subs.start_subscription(self.organization, natural_plan)
        subscribe(self.organization, self.plan)
        with self.assertRaisesMessage(ValueError, 'El plan es para otro tipo de corredora.'):
            subs.change_plan(self.organization, natural_plan)

    def test_the_messages_the_interface_shows(self):
        self.assertEqual(subs.READ_ONLY_MESSAGES, {
            'suspended': 'La cuenta de la corredora está suspendida: solo lectura.',
            TRIAL_EXPIRED: 'La prueba terminó: la cuenta está en solo lectura hasta que se active.',
        })
        self.assertEqual(subs.CANCELLED_MESSAGE, 'La suscripción de tu corredora está cancelada: ya no puedes ingresar. '
                                                 'Escribe a Nua si necesitas tus datos.')

    def test_without_a_date_the_effective_status_uses_today(self):
        subscribe(self.organization, self.plan, status='trial', trial_ends_at=timezone.localdate())
        self.assertEqual(subs.effective_status(self.organization), 'trial')
        Subscription.objects.filter(organization=self.organization).update(
            trial_ends_at=timezone.localdate() - timedelta(days=1))
        self.organization.refresh_from_db()
        self.assertEqual(subs.effective_status(self.organization), TRIAL_EXPIRED)
        self.assertEqual(subs.read_only_message(self.organization), subs.READ_ONLY_MESSAGES[TRIAL_EXPIRED])

    def test_each_transition_records_when_and_why_and_updates_the_organization(self):
        subscribe(self.organization, self.plan, status='active', status_reason='alta')
        before = timezone.now()
        result = subs.mark_past_due(self.organization)
        self.assertEqual((result.status, result.status_reason), ('past_due', ''))  # sin motivo, vacío
        self.assertGreaterEqual(result.status_changed_at, before)
        self.assertIs(self.organization.subscription, result)
        for action in (subs.mark_paid, subs.mark_past_due, subs.reactivate):
            with self.subTest(action.__name__):
                if action is subs.reactivate:
                    subs.suspend(self.organization, 'impago')
                self.assertEqual(action(self.organization).status_reason, '')
        self.assertEqual(subs.change_plan(self.organization, make_plan()).status_reason, '')
        self.assertEqual(subs.mark_past_due(self.organization, 'sin pago').status_reason, 'sin pago')

    def test_suspending_and_cancelling_need_a_reason(self):
        subscribe(self.organization, self.plan, status='active')
        for reason in ('', '   ', None):
            with self.subTest(reason=reason), self.assertRaisesMessage(ValueError, 'Indica el motivo.'):
                subs.suspend(self.organization, reason)

    def test_invalid_transitions_explain_why(self):
        subscribe(self.organization, self.plan, status='cancelled')
        with self.assertRaisesMessage(subs.InvalidTransition, 'Una suscripción cancelada no puede pasar a al día.'):
            subs.mark_paid(self.organization)
        with self.assertRaisesMessage(subs.InvalidTransition, 'Una suscripción cancelada no cambia de plan.'):
            subs.change_plan(self.organization, make_plan())

    def test_a_trial_is_extended_until_today_or_later(self):
        subscribe(self.organization, self.plan, status='trial', status_reason='alta')
        today = timezone.localdate()
        extended = subs.extend_trial(self.organization, today)
        self.assertEqual((extended.trial_ends_at, extended.status_reason), (today, ''))
        with self.assertRaisesMessage(ValueError, 'La nueva fecha de término de la prueba no puede ser pasada.'):
            subs.extend_trial(self.organization, today - timedelta(days=1))
        subs.mark_paid(self.organization)
        with self.assertRaisesMessage(subs.InvalidTransition, 'Solo se extiende una suscripción en prueba.'):
            subs.extend_trial(self.organization, today + timedelta(days=5))


@tag('integration', 'RF01', 'RF04')
class PlanQuotaRuleTests(TestCase):
    def setUp(self):
        from organizations import plans

        self.plans = plans
        self.organization = make_organization('Corredora con cupos')

    def test_storage_is_written_in_megabytes_or_gigabytes_with_a_decimal_comma(self):
        mb = self.plans.MB
        cases = {0: '0 MB', int(5 * mb): '5 MB', int(9.5 * mb): '9,5 MB', 10 * mb: '10 MB', 1023 * mb: '1023 MB',
                 1024 * mb: '1 GB', int(1.5 * 1024 * mb): '1,5 GB', 2048 * mb: '2 GB', int(1.98 * 1024 * mb): '1,98 GB'}
        for num_bytes, expected in cases.items():
            with self.subTest(expected):
                self.assertEqual(format_storage(num_bytes), expected)

    def test_storage_used_adds_photos_invoices_and_the_logo(self):
        from core.models import Bank, BankAccountType
        from people.models import Person
        from properties.models import Expense, Property, PropertyImage, PropertyType
        from organizations.testing import default_town

        landlord = Person.objects.create(organization=self.organization, rut='11111111-1', name='L', surname='P',
                                         type='landlord', email='l@ejemplo.cl', bank=Bank.objects.create(name='B'),
                                         bank_account_type=BankAccountType.objects.create(name='C'), account_num='1')
        prop = Property.objects.create(street_name='Calle', num1='1', town=default_town(), landlord=landlord,
                                       property_type=PropertyType.objects.create(name='Casa'), size=50)
        image = PropertyImage.objects.create(property=prop, image='fotos/a.jpg')
        expense = Expense.objects.create(property=prop, description='Gasto', category='Otros', amount=1000,
                                         date=timezone.localdate())
        PropertyImage.objects.filter(pk=image.pk).update(file_size=200)
        Expense.objects.filter(pk=expense.pk).update(file_size=300)
        Organization.objects.filter(pk=self.organization.pk).update(logo_size=50)
        self.organization.refresh_from_db()
        self.assertEqual(self.plans.storage_used_bytes(self.organization), 550)
        Property.objects.create(street_name='Otra', num1='2', town=default_town(), landlord=landlord,
                                property_type=prop.property_type, size=40, archived_at=timezone.now())
        self.assertEqual(self.plans.usage_summary(self.organization),
                         {'properties': 1, 'archived_properties': 1, 'users': 0, 'storage_bytes': 550})

    def test_the_storage_limit_is_inclusive_and_counts_what_a_replacement_frees(self):
        from organizations.plans import PlanLimitExceeded

        mb = self.plans.MB
        Organization.objects.filter(pk=self.organization.pk).update(max_storage_mb=1)
        self.organization.refresh_from_db()
        self.plans.check_storage_quota(self.organization, mb)  # justo el límite: se puede
        with self.assertRaises(PlanLimitExceeded) as raised:
            self.plans.check_storage_quota(self.organization, mb + 1)
        self.assertEqual(str(raised.exception.detail['detail']),
                         'El archivo no se subió: tu cuenta permite 1 MB y usas 0 MB. Borra fotos o boletas que ya no '
                         'necesites, o escribe a Nua para ampliar el espacio.')
        # Con 600 kB usados, un reemplazo que libera esos 600 kB y trae 1 MB cabe.
        Organization.objects.filter(pk=self.organization.pk).update(logo_size=600_000)
        self.organization.refresh_from_db()
        self.plans.check_storage_quota(self.organization, mb, freed_bytes=600_000)
        # Sobre el límite, sin archivo nuevo (p. ej. solo se borra uno), no se revisa nada.
        Organization.objects.filter(pk=self.organization.pk).update(logo_size=2 * mb)
        self.organization.refresh_from_db()
        self.plans.check_storage_quota(self.organization, 0)

    def test_user_quota_message_and_natural_persons(self):
        from organizations.plans import PlanLimitExceeded
        from organizations.testing import make_member

        make_member(self.organization, 'unica', role='MASTER')
        Organization.objects.filter(pk=self.organization.pk).update(max_users=1)
        self.organization.refresh_from_db()
        with self.assertRaises(PlanLimitExceeded) as raised:
            self.plans.check_user_quota(self.organization)
        self.assertEqual(str(raised.exception.detail['detail']),
                         'Tu cuenta permite 1 usuarios y ya tienes 1 activos. Elimina la cuenta de alguien que ya no '
                         'trabaje en la corredora o escribe a Nua para ampliar el cupo.')
        # En persona natural la API ya impide un segundo usuario: aquí no se revisa.
        natural = make_organization('Independiente', kind=OrganizationKind.NATURAL)
        make_member(natural, 'independiente', role='MASTER')
        self.plans.check_user_quota(natural)

    def test_property_quota_message_names_the_plan(self):
        from organizations.plans import PlanLimitExceeded

        subscribe(self.organization, make_plan(name='Plan Mini', max_properties=0))
        self.organization.refresh_from_db()
        with self.assertRaises(PlanLimitExceeded) as raised:
            self.plans.check_property_quota(self.organization)
        self.assertEqual(str(raised.exception.detail['detail']),
                         'Tu plan Plan Mini permite 0 propiedades y ya administras 0. Archiva las que ya no administras '
                         '(no cuentan para el límite) o escribe a Nua para ampliar el cupo.')

