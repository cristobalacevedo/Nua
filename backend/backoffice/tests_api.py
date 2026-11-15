"""
Fase 5 del plan de la consola: la API (sección 4.11), su matriz de permisos (5.2) y su auditoría (4.9).
"""
from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import PlatformRole, RoleChoices
from organizations.models import Organization, OrganizationKind, Subscription, SubscriptionStatus
from organizations.testing import default_town, make_member, make_organization, make_plan, subscribe
from organizations.usage import compute_usage
from properties.models import Property
from .models import AuditEntry
from organizations.tests_isolation import build_portfolio
from .tokens import BackofficeRefreshToken

User = get_user_model()


def staff(email, role):
    return User.objects.create_user(username=email, email=email, password='Cl4ve!segura', platform_role=role,
                                    first_name=email.split('@')[0].capitalize())


def url(name, *args):
    return reverse(f'backoffice:{name}', args=args)


class ConsoleAPITestCase(TestCase):
    def setUp(self):
        self.owner = staff('owner@nua.cl', PlatformRole.OWNER)
        self.operator = staff('operadora@nua.cl', PlatformRole.OPERATOR)
        self.viewer = staff('lectura@nua.cl', PlatformRole.VIEWER)
        self.legal_plan = make_plan(code='corredora-test', name='Corredora', price_uf='2.50', max_properties=150,
                                    max_users=6, max_storage_mb=10240, includes_risk=True)
        self.small_plan = make_plan(code='corredora-mini', name='Mini', price_uf='1.00', max_properties=10, max_users=2)
        self.natural_plan = make_plan(kind=OrganizationKind.NATURAL, code='independiente-test', name='Independiente',
                                      price_uf='0.80', max_properties=25)
        self.org = make_organization('Fuentes Propiedades')
        subscribe(self.org, self.legal_plan)
        self.titular = make_member(self.org, 'titular', role=RoleChoices.MASTER, first_name='Carla')
        self.broker = make_member(self.org, 'corredor', role=RoleChoices.USER, first_name='Luis')
        self.natural = make_organization('Marcela Tapia', kind=OrganizationKind.NATURAL, rut='13.456.789-9')
        subscribe(self.natural, self.natural_plan)
        self.solo = make_member(self.natural, 'marcela', role=RoleChoices.MASTER, rut='13.456.789-9')
        self.client = APIClient()

    def as_(self, user):
        self.client.force_authenticate(user)
        return self.client


ORG_PAYLOAD = {
    'street': 'Av. Providencia', 'street_number': '1208', 'phone': '+56 2 2345 6789', 'email': 'contacto@nueva.cl',
}


class PermissionMatrixTests(ConsoleAPITestCase):
    """Cada endpoint con cada actor: anónimo, usuario de corredora, superusuario sin rol, Lectura, Operador y Owner."""

    def endpoints(self):
        org, user = self.org.pk, self.broker.pk
        reads = [('get', url('summary')), ('get', url('organization-list')), ('get', url('organization-detail', org)),
                 ('get', url('organization-users', org)), ('get', url('plan-list')), ('get', url('audit-list')),
                 ('get', url('me'))]
        writes = [('patch', url('organization-detail', org), {'phone': '1'}),
                  ('patch', url('organization-limits', org), {'max_properties': 200, 'reason': 'Ajuste'}),
                  ('post', url('organization-subscription', org, 'mark-past-due'), {'reason': 'Impago'}),
                  ('post', url('organization-refresh-usage', org), {}),
                  ('post', reverse('backoffice:organization-user-operation', args=[org, user, 'deactivate']),
                   {'reason': 'Se fue'})]
        owner_only = [('post', url('plan-list'), {'code': 'x', 'name': 'X', 'organization_kind': 'legal', 'price_uf': '1'}),
                      ('get', url('staff-list')), ('post', url('staff-list'),
                                                       {'email': 'nuevo@nua.cl', 'platform_role': 'VIEWER'})]
        return reads, writes, owner_only

    def call(self, client, method, path, data=None):
        return getattr(client, method)(path, data or {}, format='json')

    def test_anonymous_agency_users_and_a_superuser_without_role_are_rejected(self):
        superuser = User.objects.create_superuser(username='root', email='root@nua.cl', password='Cl4ve!segura')
        tokens = {
            'anónimo': None,
            'titular con token de la app': str(RefreshToken.for_user(self.titular).access_token),
            'titular con token de consola': str(BackofficeRefreshToken.for_user(self.titular).access_token),
            'superusuario sin rol': str(BackofficeRefreshToken.for_user(superuser).access_token),
        }
        reads, writes, owner_only = self.endpoints()
        for actor, token in tokens.items():
            client = APIClient()
            if token:
                client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
            for method, path, *data in reads + writes + owner_only:
                response = self.call(client, method, path, data[0] if data else None)
                self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED, f'{actor} {method} {path}')

    def test_viewer_reads_but_does_not_write(self):
        reads, writes, owner_only = self.endpoints()
        client = self.as_(self.viewer)
        for method, path in reads:
            self.assertEqual(self.call(client, method, path).status_code, status.HTTP_200_OK, path)
        for method, path, *data in writes + owner_only:
            self.assertEqual(self.call(client, method, path, *data).status_code, status.HTTP_403_FORBIDDEN, path)

    def test_operator_writes_but_does_not_touch_plans_or_staff(self):
        reads, writes, owner_only = self.endpoints()
        client = self.as_(self.operator)
        for method, path in reads:
            self.assertEqual(self.call(client, method, path).status_code, status.HTTP_200_OK, path)
        for method, path, data in writes:
            self.assertIn(self.call(client, method, path, data).status_code, (200, 201), path)
        for method, path, *data in owner_only:
            self.assertEqual(self.call(client, method, path, *data).status_code, status.HTTP_403_FORBIDDEN, path)

    def test_owner_does_everything(self):
        reads, writes, owner_only = self.endpoints()
        client = self.as_(self.owner)
        for method, path, *data in reads + writes + owner_only:
            self.assertIn(self.call(client, method, path, data[0] if data else None).status_code, (200, 201), path)

    def test_the_audit_cannot_be_edited_or_deleted_through_the_api(self):
        entry = AuditEntry.objects.create(action='test.entry')
        client = self.as_(self.owner)
        for method in ('put', 'patch', 'delete'):
            response = getattr(client, method)(url('audit-detail', entry.pk), {}, format='json')
            self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED, method)
        self.assertEqual(client.delete(url('plan-detail', self.legal_plan.pk)).status_code,
                         status.HTTP_405_METHOD_NOT_ALLOWED)


class OrganizationTests(ConsoleAPITestCase):
    def test_list_filters_and_masks_the_natural_rut_for_viewers(self):
        compute_usage(self.org)
        client = self.as_(self.operator)
        rows = client.get(url('organization-list'), {'kind': 'natural'}).data['results']
        self.assertEqual([(r['display_name'], r['rut']) for r in rows], [('Marcela Tapia', '13.456.789-9')])
        rows = self.as_(self.viewer).get(url('organization-list'), {'search': '134567899'}).data['results']
        self.assertEqual(rows[0]['rut'], '13.•••.•••-9')
        detail = self.as_(self.viewer).get(url('organization-detail', self.org.pk)).data
        self.assertEqual(detail['rut'], self.org.rut)  # una persona jurídica no se enmascara
        self.assertEqual(detail['subscription']['plan']['code'], 'corredora-test')
        self.assertEqual(detail['titular']['email'], self.titular.email)
        rows = client.get(url('organization-list'), {'status': 'active', 'plan': 'corredora-test'}).data['results']
        self.assertEqual([r['id'] for r in rows], [self.org.pk])

    def test_legal_alta_is_atomic_and_shows_the_activation_link_once(self):
        payload = {
            **ORG_PAYLOAD, 'kind': 'legal', 'rut': '77.345.678-K', 'legal_name': 'Nueva Propiedades SpA',
            'display_name': 'Nueva Propiedades', 'business_activity': 'Corretaje', 'legal_representative_name': 'Ana Rojas',
            'legal_representative_rut': '12.345.678-5', 'town': default_town().pk, 'plan': self.legal_plan.pk,
            'trial_days': 14,
            'titular': {'first_name': 'Ana', 'last_name': 'Rojas', 'email': 'ana@nueva.cl', 'rut': '12.345.678-5'},
        }
        response = self.as_(self.operator).post(url('organization-list'), payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertIn('/activar#', response.data['titular_link']['activation_link'])
        self.assertEqual(response.data['subscription']['status'], 'trial')
        org = Organization.objects.get(rut='77.345.678-K')
        titular = org.users.get()
        self.assertEqual((titular.role, titular.has_usable_password()), (RoleChoices.MASTER, False))
        self.assertEqual(AuditEntry.objects.filter(action='organization.create', organization=org).count(), 1)
        # El detalle no vuelve a mostrar el enlace.
        self.assertNotIn('titular_link', self.client.get(url('organization-detail', org.pk)).data)

    def test_natural_alta_uses_the_person_as_titular(self):
        payload = {**ORG_PAYLOAD, 'kind': 'natural', 'rut': '15.234.567-4', 'first_names': 'Rosa', 'last_names': 'Díaz',
                   'town': default_town().pk, 'plan': self.natural_plan.pk, 'trial_days': 0,
                   'titular': {'email': 'rosa@diaz.cl'}}
        response = self.as_(self.owner).post(url('organization-list'), payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        org = Organization.objects.get(rut='15.234.567-4')
        titular = org.users.get()
        self.assertEqual((titular.first_name, titular.rut), ('Rosa', '15.234.567-4'))
        self.assertEqual((org.display_name, org.subscription.status), ('Rosa Díaz', SubscriptionStatus.ACTIVE))

    def test_a_failure_in_the_alta_leaves_nothing_behind(self):
        payload = {**ORG_PAYLOAD, 'kind': 'natural', 'rut': '15.234.567-4', 'first_names': 'Rosa', 'last_names': 'Díaz',
                   'town': default_town().pk, 'plan': self.natural_plan.pk, 'titular': {'email': 'rosa@diaz.cl'}}
        with mock.patch.object(User, 'save', side_effect=RuntimeError('falla al crear el titular')):
            # El 500 es esperado: assertLogs lo captura para que su traceback no ensucie la salida.
            with self.assertLogs('django.request', level='ERROR') as logs, self.assertRaises(RuntimeError):
                self.as_(self.owner).post(url('organization-list'), payload, format='json')
        self.assertIn('Internal Server Error', logs.output[0])
        self.assertFalse(Organization.objects.filter(rut='15.234.567-4').exists())
        self.assertFalse(AuditEntry.objects.filter(action='organization.create').exists())
        # Validaciones: correo en uso, plan del otro tipo, RUT repetido.
        bad = {**payload, 'plan': self.legal_plan.pk, 'rut': self.org.rut, 'titular': {'email': self.titular.email}}
        response = self.client.post(url('organization-list'), bad, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Organization.objects.count(), 2)

    def test_edit_audits_the_before_and_after(self):
        response = self.as_(self.operator).patch(url('organization-detail', self.org.pk),
                                                 {'phone': '+56 9 1111 1111', 'rut': '76.543.210-3'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['rut'], '76.543.210-3')
        entry = AuditEntry.objects.get(action='organization.update')
        self.assertEqual(entry.changes['phone']['after'], '+56 9 1111 1111')
        self.assertEqual(entry.actor, self.operator)
        # En persona natural, cambiar el RUT cambia el de su único usuario.
        self.client.patch(url('organization-detail', self.natural.pk), {'rut': '15.234.567-4'}, format='json')
        self.solo.refresh_from_db()
        self.assertEqual(self.solo.rut, '15.234.567-4')


class LimitsConvertTransferTests(ConsoleAPITestCase):
    def test_limits_need_a_reason_and_warn_when_below_usage(self):
        client = self.as_(self.operator)
        self.assertEqual(client.patch(url('organization-limits', self.org.pk), {'max_users': 3}, format='json').status_code,
                         status.HTTP_400_BAD_REQUEST)
        compute_usage(self.org)  # 2 usuarios
        response = client.patch(url('organization-limits', self.org.pk), {'max_users': 1, 'reason': 'Ajuste'},
                                format='json')
        self.assertEqual(response.data['limits']['users'], 1)
        self.assertIn('ya usa 2 usuarios', response.data['warnings'][0])
        self.assertEqual(AuditEntry.objects.get(action='organization.limits').reason, 'Ajuste')
        response = client.patch(url('organization-limits', self.natural.pk), {'max_users': 2, 'reason': 'x'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_convert_to_legal_keeps_the_data_and_the_titular(self):
        client = self.as_(self.operator)
        payload = {'rut': '77.111.222-6', 'legal_name': 'Tapia Propiedades SpA', 'business_activity': 'Corretaje',
                   'legal_representative_name': 'Marcela Tapia', 'legal_representative_rut': '13.456.789-9',
                   'plan': self.natural_plan.pk, 'reason': 'Constituyó una sociedad'}
        self.assertEqual(client.post(url('organization-convert-to-legal', self.natural.pk), payload, format='json')
                         .status_code, status.HTTP_400_BAD_REQUEST)  # plan de persona natural
        response = client.post(url('organization-convert-to-legal', self.natural.pk),
                               {**payload, 'plan': self.legal_plan.pk}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.natural.refresh_from_db()
        self.assertEqual((self.natural.kind, self.natural.rut), (OrganizationKind.LEGAL, '77.111.222-6'))
        self.solo.refresh_from_db()
        self.assertEqual((self.solo.role, self.solo.rut), (RoleChoices.MASTER, '13.456.789-9'))
        self.assertEqual(self.natural.user_limit, 6)  # ahora puede tener equipo
        again = client.post(url('organization-convert-to-legal', self.natural.pk), {**payload, 'rut': '77.111.223-4',
                                                                                   'plan': self.legal_plan.pk}, format='json')
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)

    def test_transfer_ownership_requires_identity_verification(self):
        client = self.as_(self.operator)
        data = {'new_titular': self.broker.pk, 'reason': 'El titular dejó la empresa'}
        self.assertEqual(client.post(url('organization-transfer-ownership', self.org.pk), data, format='json').status_code,
                         status.HTTP_400_BAD_REQUEST)
        response = client.post(url('organization-transfer-ownership', self.org.pk),
                               {**data, 'verification': 'Escritura y RUT verificados'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['titular']['email'], self.broker.email)
        self.titular.refresh_from_db()
        self.assertEqual(self.titular.role, RoleChoices.ADMIN)
        # En persona natural no hay a quién transferirla.
        response = client.post(url('organization-transfer-ownership', self.natural.pk),
                               {'new_titular': self.solo.pk, 'reason': 'x', 'verification': 'x'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class SubscriptionAPITests(ConsoleAPITestCase):
    def act(self, action, **data):
        return self.as_(self.operator).post(url('organization-subscription', self.org.pk, action),
                                            {'reason': 'Motivo', **data}, format='json')

    def test_transitions_through_the_api_and_invalid_ones_conflict(self):
        self.assertEqual(self.act('suspend').data['subscription']['status'], 'suspended')
        conflict = self.act('mark-past-due')
        self.assertEqual(conflict.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(conflict.data['code'], 'invalid_transition')
        self.assertEqual(self.act('reactivate').data['subscription']['status'], 'active')
        self.assertEqual(self.act('unknown').status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.as_(self.operator).post(url('organization-subscription', self.org.pk, 'suspend'), {},
                                                      format='json').status_code, status.HTTP_400_BAD_REQUEST)
        actions = list(AuditEntry.objects.order_by('id').values_list('action', flat=True))
        self.assertEqual(actions, ['subscription.suspend', 'subscription.reactivate'])  # el fallido no queda

    def test_cancel_asks_for_the_name_and_plan_downgrades_are_marked(self):
        self.assertEqual(self.act('cancel', confirmation='otra').status_code, status.HTTP_400_BAD_REQUEST)
        response = self.act('change-plan', plan=self.small_plan.pk)
        self.assertEqual(response.data['subscription']['plan']['code'], 'corredora-mini')
        self.assertTrue(AuditEntry.objects.filter(action='subscription.change_plan_down').exists())
        self.assertEqual(self.act('cancel', confirmation='fuentes propiedades').data['subscription']['status'], 'cancelled')

    def test_extend_trial(self):
        Subscription.objects.filter(organization=self.org).update(status=SubscriptionStatus.TRIAL,
                                                                  trial_ends_at=timezone.localdate())
        until = timezone.localdate() + timedelta(days=20)
        response = self.act('extend-trial', until=until.isoformat())
        self.assertEqual(response.data['subscription']['trial_ends_at'], until)


class TeamAPITests(ConsoleAPITestCase):
    def op(self, user, operation, **data):
        return self.as_(self.operator).post(
            reverse('backoffice:organization-user-operation', args=[self.org.pk, user.pk, operation]),
            {'reason': 'Motivo', **data}, format='json')

    def test_the_team_shows_minimal_fields(self):
        rows = self.as_(self.viewer).get(url('organization-users', self.org.pk)).data
        self.assertEqual(set(rows[0]), {'id', 'full_name', 'email', 'role', 'is_active', 'last_login', 'activated'})

    def test_reset_link_requires_verification_and_goes_to_the_registered_email(self):
        self.assertEqual(self.op(self.titular, 'reset-link').status_code, status.HTTP_400_BAD_REQUEST)
        response = self.op(self.titular, 'reset-link', verification='Correo registrado y RUT')
        self.assertEqual(response.data['sent_to'], self.titular.email)
        self.assertIn('/activar#', response.data['activation_link'])
        self.assertEqual(AuditEntry.objects.get(action='user.reset_link').verification, 'Correo registrado y RUT')

    def test_deactivate_rules_and_activate_checks_the_plan(self):
        self.assertEqual(self.op(self.titular, 'deactivate').status_code, status.HTTP_400_BAD_REQUEST)
        prop = build_portfolio(self.org, 'equipo', agent=self.broker)['property']
        response = self.op(self.broker, 'deactivate')
        self.assertIn('Reasigna sus 1 propiedad', response.data['detail'])
        prop.agent = self.titular
        prop.save()
        self.assertEqual(self.op(self.broker, 'deactivate').data, {'is_active': False})
        self.broker.refresh_from_db()
        self.assertFalse(self.broker.is_active)
        # Con el cupo del plan lleno, no se reactiva.
        self.org.max_users = 1
        self.org.save()
        self.assertEqual(self.op(self.broker, 'activate').data['code'], 'plan_limit')


class PlanStaffAuditTests(ConsoleAPITestCase):
    def test_plans_are_validated_and_audited(self):
        client = self.as_(self.owner)
        response = client.post(url('plan-list'), {'code': 'indep-2', 'name': 'Indep 2', 'organization_kind': 'natural',
                                                  'price_uf': '1.20', 'max_users': 3}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        response = client.post(url('plan-list'), {'code': 'indep-2', 'name': 'Indep 2', 'organization_kind': 'natural',
                                                  'price_uf': '1.20', 'max_properties': 40}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        response = client.patch(url('plan-detail', self.legal_plan.pk), {'organization_kind': 'natural'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)  # tiene suscripciones
        client.patch(url('plan-detail', self.legal_plan.pk), {'is_offered': False}, format='json')
        self.assertEqual(AuditEntry.objects.get(action='plan.update').changes['is_offered'],
                         {'before': 'True', 'after': 'False'})
        plans = {p['code']: p for p in client.get(url('plan-list')).data}
        self.assertEqual(plans['corredora-test']['subscriptions_count'], 1)

    def test_staff_accounts_get_a_console_activation_link(self):
        client = self.as_(self.owner)
        response = client.post(url('staff-list'), {'email': 'nuevo@nua.cl', 'platform_role': 'OPERATOR'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn(':5175/activar#', response.data['activation_link'])
        uid, token = response.data['activation_link'].split('#')[1].split('.', 1)
        check = APIClient().post(url('activate-check'), {'uid': uid, 'token': token}, format='json')
        self.assertEqual(check.data['platform_role'], 'OPERATOR')
        done = APIClient().post(url('activate'), {'uid': uid, 'token': token, 'new_password': 'Pradera!Norte58'},
                                format='json')
        self.assertEqual(done.status_code, status.HTTP_200_OK)

    def test_the_last_owner_stays(self):
        client = self.as_(self.owner)
        self.assertEqual(client.patch(url('staff-detail', self.owner.pk), {'platform_role': 'VIEWER'}, format='json')
                         .status_code, status.HTTP_400_BAD_REQUEST)
        other = staff('otro@nua.cl', PlatformRole.OWNER)
        response = client.patch(url('staff-detail', other.pk), {'platform_role': 'VIEWER'}, format='json')
        self.assertEqual(response.data['platform_role'], 'VIEWER')
        response = client.post(url('staff-reset-mfa', other.pk), {'reason': 'Perdió el teléfono'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(AuditEntry.objects.filter(action='staff.reset_mfa', actor=self.owner).exists())

    def test_audit_filters(self):
        self.as_(self.operator).post(url('organization-subscription', self.org.pk, 'suspend'), {'reason': 'Impago'},
                                     format='json')
        rows = self.client.get(url('audit-list'), {'organization': self.org.pk, 'action__startswith': 'subscription.'}).data
        self.assertEqual([r['action'] for r in rows['results']], ['subscription.suspend'])
        self.assertEqual(rows['results'][0]['actor']['email'], 'operadora@nua.cl')


class SummaryAndIsolationTests(ConsoleAPITestCase):
    def test_summary(self):
        Subscription.objects.filter(organization=self.natural).update(
            status=SubscriptionStatus.TRIAL, trial_ends_at=timezone.localdate() + timedelta(days=3))
        compute_usage(self.org)
        data = self.as_(self.viewer).get(url('summary')).data
        self.assertEqual(data['organizations']['total'], 2)
        self.assertEqual(data['organizations']['by_status'], {'active': 1, 'trial': 1})
        self.assertEqual(data['mrr_uf'], {'active': '2.50', 'past_due': '0', 'trial': '0.80'})
        kinds = [item['kind'] for item in data['attention']]
        self.assertEqual(kinds, ['trial_ending', 'inactive'])  # la prueba por vencer va antes que la inactividad
        self.assertEqual(data['attention'][0]['organization']['rut'], '13.•••.•••-9')
        self.assertEqual(data['totals'], {'properties': 0, 'users': 2})
        # Por id: el plan inicial «Corredora» tiene el mismo nombre y precio que el del test.
        self.assertEqual({p['id']: p['subscriptions'] for p in data['by_plan']}[self.legal_plan.id], 1)

    def test_regions_with_towns(self):
        """El domicilio del alta usa este catálogo: la app no acepta el token de la consola."""
        town = default_town()
        regions = self.as_(self.viewer).get(url('regions')).data
        region = next(r for r in regions if r['id'] == town.region_id)
        self.assertIn({'id': town.id, 'name': town.name}, region['towns'])
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(url('regions')).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_no_endpoint_reads_the_portfolio(self):
        """La consola lee OrganizationUsage, nunca las tablas de la cartera (personas, propiedades, contratos…)."""
        compute_usage(self.org)
        client = self.as_(self.owner)
        portfolio = ('"people_', '"properties_')
        for path in (url('summary'), url('organization-list'), url('organization-detail', self.org.pk),
                     url('organization-users', self.org.pk), url('plan-list'), url('audit-list')):
            with CaptureQueriesContext(connection) as ctx:
                self.assertEqual(client.get(path).status_code, status.HTTP_200_OK)
            touched = [q['sql'] for q in ctx.captured_queries if any(t in q['sql'] for t in portfolio)]
            self.assertEqual(touched, [], path)

    def test_the_list_does_not_query_once_per_organization(self):
        client = self.as_(self.owner)
        with CaptureQueriesContext(connection) as before:
            client.get(url('organization-list'))
        for n in range(3):
            org = make_organization(f'Extra {n}')
            subscribe(org, self.legal_plan)
            compute_usage(org)
        with CaptureQueriesContext(connection) as after:
            client.get(url('organization-list'))
        self.assertEqual(len(after.captured_queries), len(before.captured_queries))
