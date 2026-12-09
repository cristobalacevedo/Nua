from django.test import TestCase, tag
from organizations.testing import create_member, create_superuser_member, default_organization
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status
from django.urls import reverse
from .models import Person
from core.models import Bank, BankAccountType

User = get_user_model()

@tag('RF03')
class PeopleModelTests(TestCase):
    def setUp(self):
        self.user = create_member(username='peopleuser', password='password')
        self.bank = Bank.objects.create(name='Test Bank')
        self.account_type = BankAccountType.objects.create(name='Savings')

    def test_person_creation(self):
        person = Person.objects.create(organization=default_organization(), 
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
        landlord = Person.objects.create(organization=default_organization(), 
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
        tenant = Person.objects.create(organization=default_organization(), 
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

@tag('RF03')
class PeopleAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = create_member(username='apiuser', password='password')
        self.client.force_authenticate(user=self.user)
        
        self.bank = Bank.objects.create(name='Bank API')
        self.account_type = BankAccountType.objects.create(name='Checking API')
        
        self.person = Person.objects.create(organization=default_organization(), 
            rut='11111111-1',
            name='Test',
            surname='Person',
            email='test@example.com',
            type='broker',
            bank=self.bank,
            bank_account_type=self.account_type,
            account_num='000'
        )
        
        self.landlord = Person.objects.create(organization=default_organization(), 
            rut='11111111-1',
            name='Test',
            surname='Landlord',
            email='landlord@example.com',
            type='landlord',
            bank=self.bank,
            bank_account_type=self.account_type,
            account_num='111'
        )
        
        self.tenant = Person.objects.create(organization=default_organization(), 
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


@tag('RF03')
class PeopleListingTests(TestCase):
    """Regresión de los hallazgos B12 (paginación sin orden) y B08 (500 al borrar) de la auditoría QA."""

    def setUp(self):
        self.client = APIClient(raise_request_exception=False)
        self.client.force_authenticate(user=create_member(username='broker', password='Br0ker!pass'))
        self.common = dict(email='p@ex.com', phone='1', bank=Bank.objects.create(name='Banco'),
                           bank_account_type=BankAccountType.objects.create(name='Vista'), account_num='1')

    def test_tenant_pages_are_alphabetical_without_duplicates(self):
        import warnings
        from django.core.paginator import UnorderedObjectListWarning

        # Apellidos repetidos a propósito: el desempate por id debe mantener el orden estable.
        for i in range(15):
            # El ORM no valida el dígito verificador; basta con que cada RUT sea distinto.
            Person.objects.create(organization=default_organization(), rut=f'{20000000 + i}-0', name=f'Nombre{i:02d}', surname=f'Apellido{i % 4}',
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

        landlord = Person.objects.create(organization=default_organization(), rut='11111111-1', name='Ana', surname='Pérez', type='landlord', **self.common)
        Property.objects.create(street_name='Calle', num1='1', town=Town.objects.create(name='Santiago'),
                                landlord=landlord, property_type=PropertyType.objects.create(name='Casa'), size=50)

        response = self.client.delete(reverse('person-detail', args=[landlord.public_id]))
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(Person.objects.filter(pk=landlord.pk).exists())


@tag('regression', 'DEF-04', 'RF03')
class PersonValidationTests(TestCase):
    """Regresión de B06 (tipo de persona libre) y B07 (RUT duplicado con otro formato) de la auditoría QA."""

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(user=create_member(username='broker', password='Br0ker!pass'))
        self.bank = Bank.objects.create(name='Banco')
        self.account_type = BankAccountType.objects.create(name='Vista')

    def payload(self, rut='11.111.111-1', **kw):
        data = {'rut': rut, 'name': 'Ana', 'surname': 'Pérez', 'email': 'ana@ex.com', 'phone': '+56900000000',
                'bank': self.bank.id, 'bank_account_type': self.account_type.id, 'account_num': '123'}
        data.update(kw)
        return data

    def post(self, endpoint, **kw):
        return self.client.post(reverse(endpoint), self.payload(**kw), format='json')

    # --- RUT canónico y único por tipo (B07) ---

    def test_rut_is_stored_in_canonical_format(self):
        for raw, expected in (('11111111-1', '11.111.111-1'), ('1000005-k', '1.000.005-K')):
            response = self.post('landlord-list', rut=raw)
            self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
            self.assertEqual(response.data['rut'], expected)

    def test_same_rut_in_another_format_is_rejected(self):
        self.assertEqual(self.post('landlord-list', rut='11.111.111-1').status_code, status.HTTP_201_CREATED)
        for raw in ('11111111-1', '111111111', '11.111.111-1'):
            response = self.post('landlord-list', rut=raw)
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, raw)
            self.assertIn('Ya existe un propietario', str(response.data['rut']))
        self.assertEqual(Person.objects.filter(type='landlord').count(), 1)

    def test_same_rut_allowed_for_a_different_type(self):
        self.assertEqual(self.post('landlord-list').status_code, status.HTTP_201_CREATED)
        self.assertEqual(self.post('tenant-list', rut='11111111-1').status_code, status.HTTP_201_CREATED)

    def test_rut_filter_matches_any_format(self):
        self.post('landlord-list', rut='11.111.111-1')
        for query in ('11111111-1', '11.111.111-1', '111111111'):
            results = self.client.get(reverse('landlord-list'), {'rut': query}).data['results']
            self.assertEqual(len(results), 1, query)

    def test_invalid_rut_is_still_rejected(self):
        response = self.post('landlord-list', rut='11.111.111-2')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('rut', response.data)

    def test_database_enforces_unique_rut_per_type(self):
        from django.db import IntegrityError, transaction

        common = dict(name='A', surname='B', email='a@b.cl', phone='1', bank=self.bank,
                      bank_account_type=self.account_type, account_num='1', type='tenant')
        Person.objects.create(organization=default_organization(), rut='12.345.678-5', **common)
        with self.assertRaises(IntegrityError), transaction.atomic():
            Person.objects.create(organization=default_organization(), rut='12345678-5', **common)  # save() lo normaliza al mismo valor

    # --- Tipo de persona (B06) ---

    def test_typed_endpoint_rejects_another_type(self):
        response = self.post('landlord-list', type='tenant')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('type', response.data)
        self.assertFalse(Person.objects.exists())

    def test_typed_endpoint_assigns_its_type_when_omitted(self):
        response = self.post('tenant-list')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Person.objects.get(public_id=response.data['id']).type, 'tenant')

    def test_typed_endpoint_cannot_change_type_on_update(self):
        landlord_id = self.post('landlord-list').data['id']
        response = self.client.patch(reverse('landlord-detail', args=[landlord_id]), {'type': 'tenant'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Person.objects.get(public_id=landlord_id).type, 'landlord')

    def test_generic_endpoint_requires_a_known_type(self):
        self.assertEqual(self.post('person-list', type='alien').status_code, status.HTTP_400_BAD_REQUEST)
        response = self.post('person-list')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('type', response.data)
        self.assertEqual(self.post('person-list', type='broker').status_code, status.HTTP_201_CREATED)
