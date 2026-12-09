"""
Fase 3 del plan de la consola: planes, límites y suscripciones (secciones 4.6 y 4.10). Límites de
propiedades, usuarios y almacenamiento; archivar; acceso por estado de la suscripción en todos los
endpoints (recorriendo el router); Riesgo según el plan; transiciones; uso de cada corredora.
"""
import io
from datetime import date, timedelta
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import TestCase, tag
from django.urls import NoReverseMatch, reverse
from django.utils import timezone
from PIL import Image
from rest_framework import status
from rest_framework.test import APIClient

from nua_backend.urls import router
from properties.models import Property, PropertyType, Rental
from . import subscriptions
from .models import OrganizationKind, OrganizationUsage, Plan, Subscription, SubscriptionStatus
from .subscriptions import InvalidTransition
from .testing import default_town, make_member, make_organization, make_plan, subscribe
from .tests_isolation import build_portfolio, page

User = get_user_model()
PASSWORD = 'Cl4ve!segura'


def png(size=(4, 4)):
    buffer = io.BytesIO()
    Image.new('RGB', size, 'white').save(buffer, format='PNG')
    return SimpleUploadedFile('foto.png', buffer.getvalue(), content_type='image/png')


class PlanTestCase(TestCase):
    def setUp(self):
        self.org = make_organization('Fuentes Propiedades')
        self.plan = make_plan(name='Corredora', max_properties=2, max_users=3, max_storage_mb=1, includes_risk=True)
        subscribe(self.org, self.plan)
        self.titular = make_member(self.org, 'titular', role='MASTER', last_login=timezone.now())
        self.landlord = build_portfolio(self.org, 'base')['landlord']  # ya trae una propiedad arrendada
        self.client = APIClient()
        self.as_user(self.titular)

    def as_user(self, user):
        # Cada petición con el usuario recién leído: la suscripción de su corredora pudo cambiar.
        self.client.force_authenticate(User.objects.get(pk=user.pk))
        return self.client

    def property_payload(self, n):
        return {'street_name': f'Lira {n}', 'num1': str(n), 'town': default_town().pk, 'landlord': str(self.landlord.public_id),
                'property_type': str(PropertyType.objects.filter(organization=self.org).first().public_id), 'size': 40,
                'is_uf': False, 'price_clp': 90_000_000}

    def create_property(self, n):
        return self.as_user(self.titular).post(reverse('property-list'), self.property_payload(n), format='json')


@tag('RF04')
class PropertyLimitTests(PlanTestCase):
    def test_limit_counts_only_properties_that_are_not_archived(self):
        self.assertEqual(self.create_property(1).status_code, status.HTTP_201_CREATED)  # 2 de 2
        response = self.create_property(2)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.data['code'], 'plan_limit')
        self.assertIn('Tu plan Corredora permite 2 propiedades y ya administras 2', response.data['detail'])

        # Archivar una libera el cupo; desarchivarla con el cupo lleno, no.
        free = Property.objects.get(street_name='Lira 1')
        response = self.client.post(reverse('property-archive', args=[free.public_id]), {'reason': 'La vendió'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(response.data['archived_at'])
        self.assertEqual(self.create_property(3).status_code, status.HTTP_201_CREATED)
        response = self.client.post(reverse('property-unarchive', args=[free.public_id]))
        self.assertEqual(response.data['code'], 'plan_limit')

    def test_the_adjustment_by_nua_beats_the_plan(self):
        self.org.max_properties = 3
        self.org.save()
        self.assertEqual(self.create_property(1).status_code, status.HTTP_201_CREATED)
        self.assertEqual(self.create_property(2).status_code, status.HTTP_201_CREATED)
        response = self.create_property(3)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(response.data['detail'].startswith('Tu cuenta permite 3 propiedades'))

    def test_lowering_the_limit_below_usage_deletes_nothing(self):
        self.create_property(1)
        self.org.max_properties = 1
        self.org.save()
        self.assertEqual(Property.objects.filter(organization=self.org).count(), 2)
        self.assertEqual(self.create_property(2).status_code, status.HTTP_403_FORBIDDEN)
        # Leer y editar lo que ya existe sigue igual.
        prop = Property.objects.get(street_name='Lira 1')
        response = self.client.patch(reverse('property-detail', args=[prop.public_id]), {'size': 45}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)


@tag('RF04')
class ArchiveTests(PlanTestCase):
    def setUp(self):
        super().setUp()
        self.create_property(1)
        self.free = Property.objects.get(street_name='Lira 1')
        self.rented = Property.objects.exclude(pk=self.free.pk).get(organization=self.org)

    def test_a_property_with_an_active_rental_is_not_archived(self):
        response = self.client.post(reverse('property-archive', args=[self.rented.public_id]))
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('contrato activo', response.data['detail'])

    def test_an_archived_property_leaves_the_lists_and_admits_no_rentals_or_edits(self):
        self.client.post(reverse('property-archive', args=[self.free.public_id]), {'reason': 'La vendió'}, format='json')
        ids = {row['id'] for row in page(self.client.get(reverse('property-list')))}
        self.assertNotIn(str(self.free.public_id), ids)
        ids = {row['id'] for row in page(self.client.get(reverse('property-list'), {'archived': 'true'}))}
        self.assertEqual(ids, {str(self.free.public_id)})
        detail = self.client.get(reverse('property-detail', args=[self.free.public_id])).data
        self.assertEqual(detail['archive_reason'], 'La vendió')

        summary = self.client.get(reverse('property-summary')).data
        self.assertEqual((summary['all']['count'], summary['archived']['count']), (1, 1))
        self.assertEqual(self.client.get(reverse('dashboard-stats-list')).data['kpis']['total_properties'], 1)

        response = self.client.patch(reverse('property-detail', args=[self.free.public_id]), {'size': 99}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        tenant = Rental.objects.get(property=self.rented).tenant
        response = self.client.post(reverse('rental-list'), {
            'property': str(self.free.public_id), 'tenant': str(tenant.public_id), 'price_clp': 400_000, 'duration_months': 12,
            'start_date': date(2026, 12, 1).isoformat(),
        }, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('archivada', str(response.data['property']))
        response = self.client.post(reverse('propertyimage-list'), {'property': str(self.free.public_id), 'image': png()},
                                    format='multipart')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        # Desarchivar la devuelve a la cartera.
        response = self.client.post(reverse('property-unarchive', args=[self.free.public_id]))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data['archived_at'])

    def test_a_guest_does_not_archive(self):
        guest = make_member(self.org, 'invitada', role='GUEST')
        response = self.as_user(guest).post(reverse('property-archive', args=[self.free.public_id]))
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


@tag('RF01')
class UserAndStorageLimitTests(PlanTestCase):
    def test_the_user_limit_counts_active_users(self):
        make_member(self.org, 'admin', role='ADMIN')
        payload = {'email': 'nueva@ejemplo.cl', 'first_name': 'Rosa', 'rut': '17.456.123-0', 'role': 'USER',
                   'password': 'Pradera!Norte58', 'timezone': 'America/Santiago'}
        self.assertEqual(self.client.post(reverse('user-list'), payload, format='json').status_code, status.HTTP_201_CREATED)
        response = self.client.post(reverse('user-list'), {**payload, 'email': 'otra@ejemplo.cl', 'rut': '9.876.543-3'},
                                    format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.data['code'], 'plan_limit')
        self.assertIn('permite 3 usuarios y ya tienes 3 activos', response.data['detail'])

    def test_files_beyond_the_storage_limit_are_rejected(self):
        prop = Property.objects.filter(organization=self.org).first()
        self.assertEqual(self.client.post(reverse('propertyimage-list'), {'property': str(prop.public_id), 'image': png()},
                                          format='multipart').status_code, status.HTTP_201_CREATED)
        type(self.org).objects.filter(pk=self.org.pk).update(logo_size=1024 * 1024)  # el logo llena el MB del plan
        response = self.as_user(self.titular).post(reverse('propertyimage-list'), {'property': str(prop.public_id), 'image': png()}, format='multipart')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.data['code'], 'plan_limit')
        self.assertTrue(response.data['detail'].startswith('El archivo no se subió: tu plan Corredora permite 1 MB'))

    def test_the_file_size_is_kept_with_each_photo(self):
        prop = Property.objects.filter(organization=self.org).first()
        response = self.client.post(reverse('propertyimage-list'), {'property': str(prop.public_id), 'image': png()}, format='multipart')
        self.assertGreater(response.data['file_size'], 0)


@tag('RF01')
class SubscriptionAccessTests(PlanTestCase):
    def assert_read_only(self, code='organization_suspended'):
        client = self.as_user(self.titular)
        checked = 0
        for prefix, viewset, basename in router.registry:
            try:
                url = reverse(f'{basename}-list')
            except NoReverseMatch:
                continue
            self.assertEqual(client.get(url).status_code, status.HTTP_200_OK, basename)
            response = client.post(url, {}, format='json')
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN, basename)
            self.assertEqual(response.data['code'], code, basename)
            checked += 1
        self.assertGreater(checked, 10)
        # Las vistas con permisos propios también.
        self.assertEqual(client.patch(reverse('organization'), {'phone': '1'}, format='json').status_code,
                         status.HTTP_403_FORBIDDEN)
        self.assertEqual(client.post(reverse('organization-transfer-ownership'), {}, format='json').status_code,
                         status.HTTP_403_FORBIDDEN)

    def test_a_suspended_organization_is_read_only_in_every_endpoint(self):
        subscriptions.suspend(self.org, 'Pago pendiente de octubre')
        self.assert_read_only()
        # Salvo Mi cuenta y la contraseña.
        response = self.client.patch(reverse('user-me'), {'first_name': 'Carla'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        response = self.client.post(reverse('user-change-password'), {'current_password': PASSWORD,
                                                                      'new_password': 'Otra!Clave2026'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        me = self.client.get(reverse('user-me')).data
        self.assertEqual(me['organization']['access'], 'read_only')
        self.assertEqual(me['organization']['subscription']['status'], 'suspended')
        self.assertEqual(me['organization']['read_only_reason'], "La cuenta de la corredora está suspendida: solo lectura.")
        self.assertFalse(me['permissions']['write_portfolio'])
        self.assertFalse(me['permissions']['manage_organization'])
        self.assertTrue(me['permissions']['manage_users'])  # Equipo se sigue viendo
        self.assertEqual(me['permissions']['assignable_roles'], [])

        # Reactivar devuelve el acceso completo.
        subscriptions.reactivate(self.org)
        self.assertEqual(self.create_property(1).status_code, status.HTTP_201_CREATED)

    def test_an_expired_trial_is_read_only(self):
        sub = self.org.subscription
        sub.status, sub.trial_ends_at = SubscriptionStatus.TRIAL, timezone.localdate() - timedelta(days=1)
        sub.save()
        self.assert_read_only()
        response = self.create_property(1)
        self.assertIn('La prueba terminó', response.data['detail'])

    def test_past_due_keeps_full_access(self):
        subscriptions.mark_past_due(self.org)
        self.assertEqual(self.create_property(1).status_code, status.HTTP_201_CREATED)
        self.assertEqual(self.client.get(reverse('user-me')).data['organization']['subscription']['status'], 'past_due')

    def test_a_cancelled_organization_cannot_log_in_nor_use_its_tokens(self):
        last_login = User.objects.get(pk=self.titular.pk).last_login
        subscriptions.cancel(self.org, 'Cerró la corredora')
        response = APIClient().post(reverse('token_obtain_pair'), {'email': self.titular.email, 'password': PASSWORD},
                                    format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.data['code'], 'organization_cancelled')
        # No se entregó token, así que el ingreso no cuenta como último acceso.
        self.assertEqual(User.objects.get(pk=self.titular.pk).last_login, last_login)
        response = self.as_user(self.titular).get(reverse('property-list'))
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.data['code'], 'organization_cancelled')

    def test_without_a_subscription_access_is_full_and_unlimited(self):
        other = make_organization('Sin suscripción')
        user = make_member(other, 'sin_plan', role='MASTER')
        me = self.as_user(user).get(reverse('user-me')).data['organization']
        self.assertEqual((me['access'], me['subscription'], me['limits']['properties']), ('full', None, None))


@tag('RF09')
class RiskFeatureTests(PlanTestCase):
    def test_a_plan_without_risk_blocks_scoring_and_saving_but_not_reading(self):
        subscriptions.change_plan(self.org, make_plan(name='Básico', includes_risk=False))
        response = self.client.post(reverse('ml:scoring-predict'), {}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.data['code'], 'plan_feature')
        self.assertIn('Tu plan Básico no incluye', response.data['detail'])
        self.assertEqual(self.client.get(reverse('ml:scoring-options')).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get(reverse('risk-assessment-list')).status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.post(reverse('risk-assessment-list'), {}, format='json').data['code'], 'plan_feature')
        self.assertFalse(self.client.get(reverse('user-me')).data['organization']['features']['risk'])

    def test_scoring_still_works_when_the_account_is_read_only(self):
        subscriptions.suspend(self.org, 'Pago pendiente')
        response = self.client.post(reverse('ml:scoring-predict'), {}, format='json')
        self.assertNotEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class TransitionTests(TestCase):
    def setUp(self):
        self.org = make_organization('Corredora en prueba')
        self.plan = make_plan()
        subscriptions.start_subscription(self.org, self.plan, trial_days=10)

    def test_valid_and_invalid_transitions(self):
        self.assertEqual(self.org.subscription.status, SubscriptionStatus.TRIAL)
        with self.assertRaises(InvalidTransition):
            subscriptions.mark_past_due(self.org)  # desde la prueba no hay morosidad
        subscriptions.mark_paid(self.org, next_billing_date=date(2026, 12, 10))
        subscriptions.mark_past_due(self.org)
        with self.assertRaises(ValueError):
            subscriptions.suspend(self.org, '  ')  # suspender exige motivo
        subscriptions.suspend(self.org, 'Impago')
        self.assertIsNotNone(self.org.subscription.suspended_at)
        with self.assertRaises(InvalidTransition):
            subscriptions.mark_past_due(self.org)
        subscriptions.reactivate(self.org)
        subscriptions.cancel(self.org, 'Cerró')
        for move in (subscriptions.reactivate, subscriptions.mark_paid):
            with self.assertRaises(InvalidTransition):
                move(self.org)
        with self.assertRaises(InvalidTransition):
            subscriptions.change_plan(self.org, self.plan)

    def test_trial_extension_and_plan_kind(self):
        until = timezone.localdate() + timedelta(days=45)
        subscriptions.extend_trial(self.org, until)
        self.assertEqual(self.org.subscription.trial_ends_at, until)
        with self.assertRaises(ValueError):
            subscriptions.extend_trial(self.org, timezone.localdate() - timedelta(days=1))
        with self.assertRaises(ValueError):
            subscriptions.change_plan(self.org, make_plan(kind=OrganizationKind.NATURAL))

    def test_the_command_suspends_and_reactivates(self):
        out = StringIO()
        call_command('subscription', str(self.org.pk), 'suspend', '--reason', 'Impago', stdout=out)
        self.assertIn('suspended', out.getvalue())
        self.assertEqual(Subscription.objects.get(organization=self.org).status, SubscriptionStatus.SUSPENDED)
        call_command('subscription', self.org.rut, 'reactivate', stdout=StringIO())
        self.assertEqual(Subscription.objects.get(organization=self.org).status, SubscriptionStatus.ACTIVE)


@tag('RF01')
class NaturalPersonLimitTests(TestCase):
    def test_a_natural_person_always_has_one_user_whatever_the_plan(self):
        org = make_organization('Marcela Tapia', kind=OrganizationKind.NATURAL)
        subscribe(org, make_plan(kind=OrganizationKind.NATURAL, max_users=10))
        org.max_users = 5
        org.save()
        self.assertEqual(org.user_limit, 1)


class UsageTests(TestCase):
    def test_refresh_organization_usage_counts_each_organization(self):
        org_a, org_b = make_organization('A'), make_organization('B')
        build_portfolio(org_a, 'a')
        build_portfolio(org_b, 'b')
        archived = Property.objects.create(street_name='Archivada', num1='1', town=default_town(),
                                           landlord=Property.objects.filter(organization=org_a).first().landlord,
                                           property_type=PropertyType.objects.filter(organization=org_a).first(),
                                           size=30, price_clp=1, archived_at=timezone.now())
        make_member(org_a, 'activa', last_login=timezone.now())
        make_member(org_a, 'antigua', last_login=timezone.now() - timedelta(days=60))
        call_command('refresh_organization_usage', stdout=StringIO())
        usage = OrganizationUsage.objects.get(organization=org_a)
        self.assertEqual((usage.active_properties, usage.archived_properties, usage.current_rentals),
                         (1, 1, 1))
        self.assertEqual((usage.users, usage.active_users_30d), (2, 1))
        self.assertIsNotNone(usage.last_activity)
        self.assertEqual(OrganizationUsage.objects.get(organization=org_b).active_properties, 1)
        self.assertTrue(archived.is_archived)


class PlanCatalogTests(TestCase):
    def test_initial_plans_exist_after_migrating(self):
        codes = set(Plan.objects.values_list('code', flat=True))
        self.assertTrue({'independiente', 'independiente-plus', 'corredora', 'corredora-pro', 'piloto'} <= codes)
        self.assertFalse(Plan.objects.get(code='independiente').includes_risk)
        self.assertFalse(Plan.objects.get(code='piloto').is_offered)
