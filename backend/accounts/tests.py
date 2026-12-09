from unittest import mock

from django.test import TestCase, tag
from organizations.testing import create_member, create_superuser_member, default_organization, email_for
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status
from django.urls import reverse
from .models import RoleChoices
from .serializers import UserSerializer

User = get_user_model()

@tag('RF01')
class AccountsModelTests(TestCase):
    def setUp(self):
        self.user = create_member(
            username='testuser',
            password='testpassword',
            email='test@example.com',
            first_name='Test',
            last_name='User'
        )

    def test_user_creation(self):
        self.assertEqual(self.user.username, 'testuser')
        self.assertEqual(self.user.first_name, 'Test')
        self.assertEqual(self.user.last_name, 'User')
        self.assertEqual(self.user.role, RoleChoices.USER)
        self.assertEqual(str(self.user), 'testuser')

    def test_user_role_choices(self):
        admin_user = create_member(
            username='adminuser',
            password='testpassword',
            last_name='Admin',
            role=RoleChoices.ADMIN
        )
        self.assertEqual(admin_user.role, 'ADMIN')

@tag('RF01')
class AccountsAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user_data = {
            'username': 'apiuser',
            'password': 'apipassword',
            'email': 'api@example.com',
            'rut': '9.876.543-3',
            'first_name': 'API',
            'last_name': 'User',
            'role': RoleChoices.USER
        }
        self.user = create_member(
            username='existinguser',
            password='existingpassword',
            last_name='Existing'
        )
        self.client.force_authenticate(user=self.user)

    def test_unauthenticated_cannot_access_users(self):
        unauth_client = APIClient()
        response = unauth_client.get(reverse('user-list'))
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        response_create = unauth_client.post(reverse('user-list'), self.user_data)
        self.assertEqual(response_create.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_list_users(self):
        response = self.client.get(reverse('user-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(len(response.data) > 0)

    def test_create_user_api(self):
        # Crear usuarios es una acción de administración (ver UserAuthorizationTests).
        admin = create_member(username='creator', password='Cr3ator!pass', role=RoleChoices.ADMIN)
        self.client.force_authenticate(user=admin)
        response = self.client.post(reverse('user-list'), self.user_data)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        # El nombre de usuario es interno: se arma con el correo (el que se envía se ignora).
        self.assertEqual(response.data['username'], 'api@example.com')

    def test_login_api(self):
        client = APIClient()
        response = client.post(reverse('token_obtain_pair'), {
            'email': 'existinguser@ejemplo.cl',
            'password': 'existingpassword'
        })
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('access', response.data)
        self.assertIn('refresh', response.data)

    def test_login_uses_the_email_without_case_and_not_the_username(self):
        client = APIClient()
        ok = client.post(reverse('token_obtain_pair'), {'email': '  ExistingUser@Ejemplo.CL ', 'password': 'existingpassword'})
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        by_username = client.post(reverse('token_obtain_pair'), {'username': 'existinguser', 'password': 'existingpassword'})
        self.assertEqual(by_username.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('email', by_username.data)
        wrong = client.post(reverse('token_obtain_pair'), {'email': 'nadie@ejemplo.cl', 'password': 'existingpassword'})
        self.assertEqual(wrong.status_code, status.HTTP_401_UNAUTHORIZED)

@tag('RF01')
class AccountsSerializerTests(TestCase):
    def setUp(self):
        self.user_data = {
            'username': 'seruser',
            'password': 'serpassword',
            'email': 'ser@example.com',
            'first_name': 'Ser',
            'last_name': 'User'
        }

    def test_user_serializer_create(self):
        serializer = UserSerializer(data=self.user_data)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        user = serializer.save()
        self.assertEqual(user.username, 'ser@example.com')
        self.assertEqual(user.role, 'USER')
        self.assertTrue(user.check_password('serpassword'))


@tag('regression', 'DEF-01', 'RF01')
class UserAuthorizationTests(TestCase):
    """Regresión del hallazgo C1 de la auditoría QA (2026-11-05): escalada de privilegios en /api/users/."""

    def setUp(self):
        self.master = create_member(username='master', password='M4ster!pass', role=RoleChoices.MASTER)
        self.admin = create_member(username='admin1', password='Adm1n!pass', role=RoleChoices.ADMIN)
        self.user = create_member(username='plain', password='Pl4in!pass', role=RoleChoices.USER)
        self.guest = create_member(username='guest', password='Gu3st!pass', role=RoleChoices.GUEST)
        self.superuser = create_superuser_member(username='root', password='R00t!pass')
        self.client = APIClient()

    def as_user(self, user):
        self.client.force_authenticate(user=user)
        return self.client

    def detail(self, user):
        return reverse('user-detail', args=[user.public_id])

    # --- Usuarios sin rol de administración ---

    def test_guest_cannot_escalate_own_role(self):
        for url in (self.detail(self.guest), reverse('user-me')):
            response = self.as_user(self.guest).patch(url, {'role': RoleChoices.MASTER}, format='json')
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn('role', response.data)
        self.guest.refresh_from_db()
        self.assertEqual(self.guest.role, RoleChoices.GUEST)

    def test_guest_cannot_change_password_through_profile(self):
        for url in (self.detail(self.guest), reverse('user-me')):
            response = self.as_user(self.guest).patch(url, {'password': 'x'}, format='json')
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn('password', response.data)
        self.guest.refresh_from_db()
        self.assertTrue(self.guest.check_password('Gu3st!pass'))

    def test_profile_accepts_unchanged_role_field(self):
        # Un PUT del perfil completo trae el rol actual: no debe fallar por eso.
        response = self.as_user(self.guest).patch(
            reverse('user-me'), {'role': RoleChoices.GUEST, 'first_name': 'Invitado'}, format='json'
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_guest_cannot_touch_other_accounts(self):
        client = self.as_user(self.guest)
        self.assertEqual(client.get(self.detail(self.admin)).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            client.patch(self.detail(self.admin), {'password': 'hacked123!'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(client.delete(self.detail(self.admin)).status_code, status.HTTP_403_FORBIDDEN)
        self.admin.refresh_from_db()
        self.assertTrue(self.admin.check_password('Adm1n!pass'))
        self.assertTrue(User.objects.filter(pk=self.admin.pk).exists())

    def test_regular_user_lists_only_itself(self):
        response = self.as_user(self.user).get(reverse('user-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([u['id'] for u in response.data['results']], [str(self.user.public_id)])

    def test_regular_user_cannot_create_users(self):
        response = self.as_user(self.user).post(
            reverse('user-list'), {'username': 'new', 'password': 'N3w!password'}, format='json'
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    # --- Perfil propio y cambio de contraseña ---

    def test_me_returns_and_updates_own_profile(self):
        client = self.as_user(self.user)
        self.assertEqual(client.get(reverse('user-me')).data['username'], 'plain')
        response = client.patch(reverse('user-me'), {'first_name': 'Ana', 'last_name': 'Pérez'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertEqual((self.user.first_name, self.user.last_name), ('Ana', 'Pérez'))

    def test_change_password_requires_current_password(self):
        response = self.as_user(self.user).post(
            reverse('user-change-password'),
            {'current_password': 'wrong', 'new_password': 'Otr4Clave!segura'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('current_password', response.data)

    def test_change_password_rejects_weak_password(self):
        response = self.as_user(self.user).post(
            reverse('user-change-password'),
            {'current_password': 'Pl4in!pass', 'new_password': '1'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('new_password', response.data)

    def test_change_password_success(self):
        response = self.as_user(self.user).post(
            reverse('user-change-password'),
            {'current_password': 'Pl4in!pass', 'new_password': 'Otr4Clave!segura'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password('Otr4Clave!segura'))

    # --- Administradores ---

    def test_admin_creates_user_with_lower_role(self):
        response = self.as_user(self.admin).post(
            reverse('user-list'),
            {'email': 'nuevo@ejemplo.cl', 'rut': '9.876.543-3', 'password': 'Nuev0!segura', 'role': RoleChoices.USER},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertNotIn('password', response.data)
        self.assertTrue(User.objects.get(email='nuevo@ejemplo.cl').check_password('Nuev0!segura'))

    def test_create_user_requires_email_and_rut(self):
        response = self.as_user(self.admin).post(reverse('user-list'), {'password': 'Nuev0!segura'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('email', response.data)
        response = self.as_user(self.admin).post(reverse('user-list'), {'email': 'sinrut@ejemplo.cl',
                                                                          'password': 'Nuev0!segura'}, format='json')
        self.assertEqual(response.data['rut'], ['Falta el RUT de la persona.'])

    def test_create_user_without_password_is_400(self):
        response = self.as_user(self.admin).post(reverse('user-list'), {'email': 'nopass@ejemplo.cl',
                                                                          'rut': '9.876.543-3'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('password', response.data)

    def test_create_user_with_weak_password_is_400(self):
        response = self.as_user(self.admin).post(
            reverse('user-list'), {'username': 'weak', 'password': '123'}, format='json'
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_admin_cannot_grant_equal_or_higher_role(self):
        client = self.as_user(self.admin)
        for role in (RoleChoices.ADMIN, RoleChoices.MASTER):
            response = client.patch(self.detail(self.user), {'role': role}, format='json')
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.user.refresh_from_db()
        self.assertEqual(self.user.role, RoleChoices.USER)

    def test_admin_cannot_modify_or_delete_higher_accounts(self):
        client = self.as_user(self.admin)
        for target in (self.master, self.superuser):
            self.assertEqual(client.get(self.detail(target)).status_code, status.HTTP_200_OK)
            self.assertEqual(
                client.patch(self.detail(target), {'password': 'Hack3d!pass'}, format='json').status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(client.delete(self.detail(target)).status_code, status.HTTP_403_FORBIDDEN)
        self.master.refresh_from_db()
        self.assertTrue(self.master.check_password('M4ster!pass'))

    def test_admin_resets_password_of_lower_account(self):
        response = self.as_user(self.admin).patch(
            self.detail(self.user), {'password': 'Res3t!segura'}, format='json'
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password('Res3t!segura'))

    def test_admin_cannot_change_own_role(self):
        response = self.as_user(self.admin).patch(self.detail(self.admin), {'role': RoleChoices.MASTER}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.admin.refresh_from_db()
        self.assertEqual(self.admin.role, RoleChoices.ADMIN)

    def test_nobody_can_delete_own_account(self):
        response = self.as_user(self.master).delete(self.detail(self.master))
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(User.objects.filter(pk=self.master.pk).exists())

    def test_master_and_django_superuser_manage_everyone_but_the_titular_role(self):
        for actor in (self.master, self.superuser):
            response = self.as_user(actor).patch(self.detail(self.admin), {'role': RoleChoices.SUPERUSER}, format='json')
            self.assertEqual(response.status_code, status.HTTP_200_OK)
            self.admin.refresh_from_db()
            self.assertEqual(self.admin.role, RoleChoices.SUPERUSER)
            self.admin.role = RoleChoices.ADMIN
            self.admin.save()
            # El titular no se asigna: se transfiere (api/organization/transfer-ownership/).
            response = self.as_user(actor).patch(self.detail(self.admin), {'role': RoleChoices.MASTER}, format='json')
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn('transfiere', str(response.data['role'][0]))
        # Ni el superusuario edita o elimina al titular desde Equipo.
        self.assertEqual(self.as_user(self.superuser).delete(self.detail(self.master)).status_code,
                         status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.as_user(self.superuser).delete(self.detail(self.guest)).status_code,
            status.HTTP_204_NO_CONTENT,
        )


@tag('RF13')
class UserTimezoneTests(TestCase):
    """Zona horaria configurable por usuario: define qué día es "hoy" en la API."""

    def setUp(self):
        from datetime import date
        from core.models import Bank, BankAccountType, Town
        from people.models import Person
        from properties.models import Payment, Property, PropertyType, Rental

        self.santiago = create_member(username='cl', password='Cl1ente!pass')  # zona por defecto
        self.utc = create_member(username='utc', password='Utc!pass123', timezone='UTC')
        common = dict(email='p@x.cl', phone='1', bank=Bank.objects.create(name='B'),
                      bank_account_type=BankAccountType.objects.create(name='V'), account_num='1')
        landlord = Person.objects.create(organization=default_organization(), rut='11111111-1', name='L', surname='L', type='landlord', **common)
        tenant = Person.objects.create(organization=default_organization(), rut='12345678-5', name='T', surname='T', type='tenant', **common)
        prop = Property.objects.create(street_name='C', num1='1', town=Town.objects.create(name='S'),
                                       landlord=landlord, property_type=PropertyType.objects.create(name='Casa'),
                                       size=40, available=False)
        rental = Rental.objects.create(property=prop, tenant=tenant, price_clp=100000, duration_months=1,
                                       start_date=date(2026, 11, 1))
        self.payment = Payment.objects.create(rental=rental, due_date=date(2026, 11, 1), amount=100000)

    def jwt_client(self, username, password):
        client = APIClient()
        token = client.post(reverse('token_obtain_pair'), {'email': email_for(username), 'password': password}).data['access']
        client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
        return client

    @staticmethod
    def frozen_utc(*args):
        from datetime import datetime, timezone as dt_timezone
        from unittest import mock
        return mock.patch('django.utils.timezone.now', return_value=datetime(*args, tzinfo=dt_timezone.utc))

    def test_default_timezone_is_santiago(self):
        self.assertEqual(self.santiago.timezone, 'America/Santiago')

    def test_user_updates_own_timezone(self):
        client = self.jwt_client('cl', 'Cl1ente!pass')
        response = client.patch(reverse('user-me'), {'timezone': 'America/Lima'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['timezone'], 'America/Lima')
        response = client.patch(reverse('user-me'), {'timezone': 'Marte/Olympus'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('timezone', response.data)

    def test_login_token_includes_timezone(self):
        import base64
        import json

        token = APIClient().post(reverse('token_obtain_pair'),
                                 {'email': 'utc@ejemplo.cl', 'password': 'Utc!pass123'}).data['access']
        payload = token.split('.')[1]
        claims = json.loads(base64.urlsafe_b64decode(payload + '=' * (-len(payload) % 4)))
        self.assertEqual(claims['timezone'], 'UTC')

    # El resumen incluye la UF de mindicador.cl: se simula para no depender de la red.
    @tag('regression', 'DEF-06')
    @mock.patch('core.uf_utils.get_uf_value', return_value=None)
    def test_dashboard_month_follows_user_timezone(self, _get_uf_value):
        santiago = self.jwt_client('cl', 'Cl1ente!pass')
        utc = self.jwt_client('utc', 'Utc!pass123')
        # 02:00 UTC del 1 de diciembre: en Santiago (UTC-3) todavía es 30 de noviembre.
        with self.frozen_utc(2026, 12, 1, 2, 0):
            first = santiago.get(reverse('dashboard-stats-list')).data
            second = utc.get(reverse('dashboard-stats-list')).data
            third = santiago.get(reverse('dashboard-stats-list')).data

        self.assertEqual((first['today'], first['timezone']), ('2026-11-30', 'America/Santiago'))
        self.assertEqual(first['cashflow_chart'][-1]['period'], '2026-11')
        self.assertEqual(first['kpis']['total_expected'], 100000)
        # La zona del usuario anterior no se filtra a la petición siguiente.
        self.assertEqual((second['today'], second['timezone']), ('2026-12-01', 'UTC'))
        self.assertEqual(second['cashflow_chart'][-1]['period'], '2026-12')
        self.assertEqual(second['kpis']['total_expected'], 0)
        self.assertEqual(third['timezone'], 'America/Santiago')

    @tag('regression', 'DEF-06')
    def test_future_payment_date_uses_user_timezone(self):
        url = reverse('payment-detail', args=[self.payment.public_id])
        # 02:00 UTC del 6 de noviembre: en Santiago aún es el 5, así que el 6 es "futuro".
        with self.frozen_utc(2026, 11, 6, 2, 0):
            response = self.jwt_client('cl', 'Cl1ente!pass').patch(url, {'payment_date': '2026-11-06'}, format='json')
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            response = self.jwt_client('utc', 'Utc!pass123').patch(url, {'payment_date': '2026-11-06'}, format='json')
            self.assertEqual(response.status_code, status.HTTP_200_OK)
