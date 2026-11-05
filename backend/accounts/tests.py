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
