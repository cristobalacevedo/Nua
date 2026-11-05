from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status
from django.urls import reverse
from .models import Person
from core.models import Bank, BankAccountType

User = get_user_model()

class PeopleModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='peopleuser', password='password')
        self.bank = Bank.objects.create(name='Test Bank')
        self.account_type = BankAccountType.objects.create(name='Savings')

    def test_person_creation(self):
        person = Person.objects.create(
            rut='11111111-1',
            name='John',
            surname='Doe',
            email='john@example.com',
            phone='12345678',
            type='admin',
            bank=self.bank,
            bank_account_type=self.account_type,
            account_num='123'
        )
        self.assertEqual(str(person), 'John Doe')

    def test_landlord_creation(self):
        landlord = Person.objects.create(
            rut='11111111-1',
            name='Jane',
            surname='Smith',
            email='jane@example.com',
            phone='87654321',
            type='landlord',
            bank=self.bank,
            bank_account_type=self.account_type,
            account_num='456',
            has_rentals=True
        )
        self.assertEqual(str(landlord), 'Jane Smith')

    def test_tenant_creation(self):
        tenant = Person.objects.create(
            rut='11111111-1',
            name='Bob',
            surname='Brown',
            email='bob@example.com',
            phone='55555555',
            type='tenant',
            bank=self.bank,
            bank_account_type=self.account_type,
            account_num='789'
        )
        self.assertEqual(str(tenant), 'Bob Brown')

class PeopleAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username='apiuser', password='password')
        self.client.force_authenticate(user=self.user)
        
        self.bank = Bank.objects.create(name='Bank API')
        self.account_type = BankAccountType.objects.create(name='Checking API')
        
        self.person = Person.objects.create(
            rut='11111111-1',
            name='Test',
            surname='Person',
            email='test@example.com',
            type='broker',
            bank=self.bank,
            bank_account_type=self.account_type,
            account_num='000'
        )
        
        self.landlord = Person.objects.create(
            rut='11111111-1',
            name='Test',
            surname='Landlord',
            email='landlord@example.com',
            type='landlord',
            bank=self.bank,
            bank_account_type=self.account_type,
            account_num='111'
        )
        
        self.tenant = Person.objects.create(
            rut='11111111-1',
            name='Test',
            surname='Tenant',
            email='tenant@example.com',
            type='tenant',
            bank=self.bank,
            bank_account_type=self.account_type,
            account_num='222'
        )

    def test_list_people(self):
        response = self.client.get(reverse('person-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # Person model includes Landlord and Tenant due to multi-table inheritance
        self.assertTrue(len(response.data) >= 1)

    def test_list_landlords(self):
        response = self.client.get(reverse('landlord-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(len(response.data) >= 1)

    def test_list_tenants(self):
        response = self.client.get(reverse('tenant-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(len(response.data) >= 1)


class PeopleListingTests(TestCase):
    """Regresión de los hallazgos B12 (paginación sin orden) y B08 (500 al borrar) de la auditoría QA."""

    def setUp(self):
        self.client = APIClient(raise_request_exception=False)
        self.client.force_authenticate(user=User.objects.create_user(username='broker', password='Br0ker!pass'))
        self.common = dict(email='p@ex.com', phone='1', bank=Bank.objects.create(name='Banco'),
                           bank_account_type=BankAccountType.objects.create(name='Vista'), account_num='1')

    def test_tenant_pages_are_alphabetical_without_duplicates(self):
        import warnings
        from django.core.paginator import UnorderedObjectListWarning

        # Apellidos repetidos a propósito: el desempate por id debe mantener el orden estable.
        for i in range(15):
            Person.objects.create(rut='12345678-5', name=f'Nombre{i:02d}', surname=f'Apellido{i % 4}',
                                  type='tenant', **self.common)
        with warnings.catch_warnings():
            warnings.simplefilter('error', UnorderedObjectListWarning)
            page1 = self.client.get(reverse('tenant-list')).data['results']
            page2 = self.client.get(reverse('tenant-list') + '?page=2').data['results']

        ids = [p['id'] for p in page1 + page2]
        self.assertEqual(len(ids), 15)
        self.assertEqual(len(set(ids)), 15)
        keys = [(p['surname'], p['name'], p['id']) for p in page1 + page2]
        self.assertEqual(keys, sorted(keys))

    def test_deleting_person_with_properties_returns_400(self):
        from core.models import Town
        from properties.models import Property, PropertyType

        landlord = Person.objects.create(rut='11111111-1', name='Ana', surname='Pérez', type='landlord', **self.common)
        Property.objects.create(street_name='Calle', num1='1', town=Town.objects.create(name='Santiago'),
                                landlord=landlord, property_type=PropertyType.objects.create(name='Casa'), size=50)

        response = self.client.delete(reverse('person-detail', args=[landlord.pk]))
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(Person.objects.filter(pk=landlord.pk).exists())
