from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status
from django.urls import reverse
from .models import Country, Region, Town, Bank, BankAccountType, Notification

User = get_user_model()

class CoreModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='coreuser', password='password')
        self.country = Country.objects.create(name='Chile')
        self.region = Region.objects.create(name='RM', country=self.country)
        self.town = Town.objects.create(name='Santiago', region=self.region)
        self.bank = Bank.objects.create(name='Banco de Chile')
        self.account_type = BankAccountType.objects.create(name='Cuenta Corriente')
        self.notification = Notification.objects.create(
            user=self.user,
            title='Test Notif',
            message='Test message',
            type='system'
        )

    def test_country_creation(self):
        self.assertEqual(str(self.country), 'Chile')

    def test_region_creation(self):
        self.assertEqual(str(self.region), 'RM')
        self.assertEqual(self.region.country, self.country)

    def test_town_creation(self):
        self.assertEqual(str(self.town), 'Santiago')
        self.assertEqual(self.town.region, self.region)

    def test_bank_creation(self):
        self.assertEqual(str(self.bank), 'Banco de Chile')

    def test_bank_account_type_creation(self):
        self.assertEqual(str(self.account_type), 'Cuenta Corriente')

    def test_notification_creation(self):
        self.assertEqual(str(self.notification), f"Test Notif - {self.user.email}")
        self.assertFalse(self.notification.is_read)

class CoreAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username='apicoreuser', password='password')
        self.client.force_authenticate(user=self.user)
        
        self.country = Country.objects.create(name='Chile')
        self.region = Region.objects.create(name='RM', country=self.country)
        self.town = Town.objects.create(name='Santiago', region=self.region)
        self.bank = Bank.objects.create(name='Banco Estado')
        self.account_type = BankAccountType.objects.create(name='Cuenta Vista')
        
        self.notification = Notification.objects.create(
            user=self.user,
            title='Test Notif',
            message='Message',
            type='system'
        )

    def test_list_countries(self):
        response = self.client.get(reverse('country-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['name'], 'Chile')

    def test_list_regions(self):
        response = self.client.get(reverse('region-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)

    def test_list_towns(self):
        response = self.client.get(reverse('town-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['region_name'], 'RM')

    def test_list_banks(self):
        response = self.client.get(reverse('bank-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_list_bank_account_types(self):
        response = self.client.get(reverse('bankaccounttype-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_health_check_public(self):
        unauth_client = APIClient()
        response = unauth_client.get(reverse('health_check'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data.get('status'), 'ok')

    def test_notifications_endpoints(self):
        # List
        response = self.client.get(reverse('notification-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)

        # Mark read
        mark_read_url = reverse('notification-mark-read', kwargs={'pk': self.notification.pk})
        response = self.client.post(mark_read_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.notification.refresh_from_db()
        self.assertTrue(self.notification.is_read)

        # Mark all read
        Notification.objects.create(user=self.user, title='Another', message='...', type='system')
        mark_all_read_url = reverse('notification-mark-all-read')
        response = self.client.post(mark_all_read_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        unread = Notification.objects.filter(user=self.user, is_read=False).count()
        self.assertEqual(unread, 0)
