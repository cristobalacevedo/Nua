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
