from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status
from django.urls import reverse
from .models import RoleChoices
from .serializers import UserSerializer

User = get_user_model()

class AccountsModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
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
        admin_user = User.objects.create_user(
            username='adminuser',
            password='testpassword',
            last_name='Admin',
            role=RoleChoices.ADMIN
        )
        self.assertEqual(admin_user.role, 'ADMIN')

class AccountsAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user_data = {
            'username': 'apiuser',
            'password': 'apipassword',
            'email': 'api@example.com',
            'first_name': 'API',
            'last_name': 'User',
            'role': RoleChoices.USER
        }
        self.user = User.objects.create_user(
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
        admin = User.objects.create_user(username='creator', password='Cr3ator!pass', role=RoleChoices.ADMIN)
        self.client.force_authenticate(user=admin)
        response = self.client.post(reverse('user-list'), self.user_data)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['username'], 'apiuser')

    def test_login_api(self):
        client = APIClient()
        response = client.post(reverse('token_obtain_pair'), {
            'username': 'existinguser',
            'password': 'existingpassword'
        })
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('access', response.data)
        self.assertIn('refresh', response.data)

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
        self.assertEqual(user.username, 'seruser')
        self.assertEqual(user.role, 'USER')
        self.assertTrue(user.check_password('serpassword'))


class UserAuthorizationTests(TestCase):
    """Regresión del hallazgo C1 de la auditoría QA (2026-11-05): escalada de privilegios en /api/users/."""

    def setUp(self):
        self.master = User.objects.create_user(username='master', password='M4ster!pass', role=RoleChoices.MASTER)
        self.admin = User.objects.create_user(username='admin1', password='Adm1n!pass', role=RoleChoices.ADMIN)
        self.user = User.objects.create_user(username='plain', password='Pl4in!pass', role=RoleChoices.USER)
        self.guest = User.objects.create_user(username='guest', password='Gu3st!pass', role=RoleChoices.GUEST)
        self.superuser = User.objects.create_superuser(username='root', password='R00t!pass')
        self.client = APIClient()

    def as_user(self, user):
        self.client.force_authenticate(user=user)
        return self.client

    def detail(self, user):
        return reverse('user-detail', args=[user.pk])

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
        self.assertEqual([u['id'] for u in response.data['results']], [self.user.pk])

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
            {'username': 'nuevo', 'password': 'Nuev0!segura', 'role': RoleChoices.USER},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertNotIn('password', response.data)
        self.assertTrue(User.objects.get(username='nuevo').check_password('Nuev0!segura'))

    def test_create_user_without_password_is_400(self):
        response = self.as_user(self.admin).post(reverse('user-list'), {'username': 'nopass'}, format='json')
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

    def test_master_and_django_superuser_manage_everyone(self):
        for actor in (self.master, self.superuser):
            response = self.as_user(actor).patch(self.detail(self.admin), {'role': RoleChoices.MASTER}, format='json')
            self.assertEqual(response.status_code, status.HTTP_200_OK)
            self.admin.refresh_from_db()
            self.assertEqual(self.admin.role, RoleChoices.MASTER)
            self.admin.role = RoleChoices.ADMIN
            self.admin.save()
        self.assertEqual(
            self.as_user(self.superuser).delete(self.detail(self.guest)).status_code,
            status.HTTP_204_NO_CONTENT,
        )
