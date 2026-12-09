"""
Fase 7 (Configuración): B8 (último acceso y permisos del perfil para Equipo) y B9 (catálogos y
mensajes en español).
"""
from django.contrib.auth import get_user_model
from django.test import TestCase, tag
from organizations.testing import create_member, create_superuser_member, default_organization
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

from accounts.models import RoleChoices
from core.models import Bank, BankAccountType, Region, Town
from people.models import Person, PersonType
from properties.models import Property, PropertyType

User = get_user_model()


@tag('RF01')
class TeamTests(TestCase):
    def setUp(self):
        self.master = create_member(username='master', password='M4ster!pass', role=RoleChoices.MASTER)
        self.admin = create_member(username='admin1', password='Adm1n!pass', role=RoleChoices.ADMIN)
        self.other_admin = create_member(username='admin2', password='Adm2n!pass', role=RoleChoices.ADMIN)
        self.user = create_member(username='plain', password='Pl4in!pass', role=RoleChoices.USER)
        self.root = create_superuser_member(username='root', password='R00t!pass')

    def as_user(self, user):
        client = APIClient()
        client.force_authenticate(user)
        return client

    def test_login_records_last_login(self):
        self.assertIsNone(self.user.last_login)
        client = APIClient()
        response = client.post(reverse('token_obtain_pair'), {'email': 'plain@ejemplo.cl', 'password': 'Pl4in!pass'})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertIsNotNone(self.user.last_login)

        client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        me = client.get(reverse('user-me')).data
        self.assertIsNotNone(me['last_login'])
        team = {u['username']: u for u in self.as_user(self.admin).get(reverse('user-list')).data['results']}
        self.assertIsNotNone(team['plain']['last_login'])
        self.assertIsNone(team['admin2']['last_login'])

    def test_last_login_is_read_only(self):
        response = self.as_user(self.admin).patch(
            reverse('user-detail', args=[self.user.public_id]), {'last_login': '2020-01-01T00:00:00Z'}, format='json'
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertIsNone(self.user.last_login)

    def test_profile_permissions_follow_role_rules(self):
        def permissions(user):
            return self.as_user(user).get(reverse('user-me')).data['permissions']

        # El rol de titular (MASTER) no se asigna: se transfiere.
        below_titular = ['ADMIN', 'SUPERUSER', 'USER', 'GUEST']
        self.assertEqual(permissions(self.master),
                         {'manage_users': True, 'manage_catalogs': True, 'manage_organization': True,
                          'assignable_roles': below_titular, 'transfer_ownership': True, 'assign_agents': True,
                          'write_portfolio': True, 'see_all_properties': True, 'view_plan': True})
        self.assertEqual(permissions(self.root)['assignable_roles'], below_titular)
        self.assertFalse(permissions(self.root)['transfer_ownership'])
        self.assertEqual(permissions(self.admin),
                         {'manage_users': True, 'manage_catalogs': True, 'manage_organization': True,
                          'assignable_roles': ['SUPERUSER', 'USER', 'GUEST'], 'transfer_ownership': False,
                          'assign_agents': True, 'write_portfolio': True, 'see_all_properties': True, 'view_plan': True})
        self.assertEqual(permissions(self.user),
                         {'manage_users': False, 'manage_catalogs': False, 'manage_organization': False,
                          'assignable_roles': [], 'transfer_ownership': False, 'assign_agents': False,
                          'write_portfolio': True, 'see_all_properties': True, 'view_plan': False})

    def test_team_marks_which_accounts_the_actor_can_manage(self):
        team = {u['username']: u['manageable'] for u in self.as_user(self.admin).get(reverse('user-list')).data['results']}
        # Un Admin solo administra rangos menores; nunca su propia cuenta (esa se edita en Mi cuenta).
        self.assertEqual(team, {'master': False, 'admin1': False, 'admin2': False, 'plain': True, 'root': False})
        team = {u['username']: u['manageable'] for u in self.as_user(self.master).get(reverse('user-list')).data['results']}
        self.assertEqual(team, {'master': False, 'admin1': True, 'admin2': True, 'plain': True, 'root': True})

    def test_superuser_flag_is_exposed_and_read_only(self):
        team = {u['username']: u['is_superuser'] for u in self.as_user(self.master).get(reverse('user-list')).data['results']}
        self.assertEqual(team, {'master': False, 'admin1': False, 'admin2': False, 'plain': False, 'root': True})
        self.assertTrue(self.as_user(self.root).get(reverse('user-me')).data['is_superuser'])
        response = self.as_user(self.master).patch(
            reverse('user-detail', args=[self.user.public_id]), {'is_superuser': True}, format='json'
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_superuser)

    def test_api_messages_are_in_spanish(self):
        client = self.as_user(self.admin)
        weak = client.post(reverse('user-list'), {'email': 'nuevo@ejemplo.cl', 'rut': '9.876.543-3',
                                                  'password': 'password'}, format='json')
        self.assertEqual(weak.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('Esta contraseña es demasiado común.', weak.data['password'])

        # Se ingresa con el correo: no puede repetirse, sin importar mayúsculas.
        taken = client.post(reverse('user-list'), {'email': 'PLAIN@ejemplo.cl', 'rut': '9.876.543-3',
                                                   'password': 'Otr4!segura'}, format='json')
        self.assertEqual(taken.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(taken.data['email'], ['Ese correo ya está en uso en Nua. Usa otro.'])

        wrong = APIClient().post(reverse('token_obtain_pair'), {'email': 'plain@ejemplo.cl', 'password': 'mala'})
        self.assertEqual(wrong.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertTrue(str(wrong.data['detail']).startswith('No se encontró una cuenta'))


@tag('RF04')
class CatalogTests(TestCase):
    def setUp(self):
        # Las comunas van antes que los usuarios: la corredora de prueba usa una que ya existe.
        self.region = Region.objects.create(name='Metropolitana')
        self.town = Town.objects.create(name='Ñuñoa', region=self.region)
        Town.objects.create(name='Providencia', region=self.region)
        Region.objects.create(name='Aysén')
        self.admin = create_member(username='admin1', password='Adm1n!pass', role=RoleChoices.ADMIN)
        self.user = create_member(username='plain', password='Pl4in!pass', role=RoleChoices.USER)
        # Tipos propios de la corredora: los que su administrador puede renombrar y eliminar.
        self.house = PropertyType.objects.create(name='Casa', organization=default_organization())
        self.loft = PropertyType.objects.create(name='Loft', organization=default_organization())
        landlord = Person.objects.create(organization=default_organization(), 
            type=PersonType.LANDLORD, name='Ana', surname='Rojas', rut='11.111.111-1', email='ana@nua.cl',
            phone='+56911111111', bank=Bank.objects.create(name='Banco Uno'),
            bank_account_type=BankAccountType.objects.create(name='Corriente'), account_num='123',
        )
        Property.objects.create(
            street_name='Irarrázaval', num1='100', town=self.town, property_type=self.house, landlord=landlord,
            size=60, price_clp=100_000_000,
        )

    def as_user(self, user):
        client = APIClient()
        client.force_authenticate(user)
        return client

    def test_property_types_show_their_usage(self):
        types = self.as_user(self.user).get(reverse('propertytype-list')).data
        self.assertEqual([(t['name'], t['properties_count']) for t in types], [('Casa', 1), ('Loft', 0)])

    def test_regions_show_how_many_towns_they_have(self):
        regions = {r['name']: r['towns_count'] for r in self.as_user(self.user).get(reverse('region-list')).data}
        self.assertEqual(regions, {'Metropolitana': 2, 'Aysén': 0})

    def test_property_type_in_use_cannot_be_deleted(self):
        client = self.as_user(self.admin)
        response = client.delete(reverse('propertytype-detail', args=[self.house.public_id]))
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['detail'],
                         'No se puede eliminar el tipo de propiedad porque hay propiedades que lo usan.')
        self.assertEqual(client.delete(reverse('propertytype-detail', args=[self.loft.public_id])).status_code,
                         status.HTTP_204_NO_CONTENT)

    def test_property_type_names_do_not_repeat(self):
        client = self.as_user(self.admin)
        duplicate = client.post(reverse('propertytype-list'), {'name': '  casa '}, format='json')
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(duplicate.data['name'], ['Ya existe el tipo «casa».'])

        created = client.post(reverse('propertytype-list'), {'name': ' Bodega '}, format='json')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual((created.data['name'], created.data['properties_count']), ('Bodega', 0))
        # Renombrar con el mismo nombre (otra capitalización) no choca consigo mismo.
        renamed = client.patch(reverse('propertytype-detail', args=[self.loft.public_id]), {'name': 'LOFT'}, format='json')
        self.assertEqual(renamed.status_code, status.HTTP_200_OK)

    def test_only_admins_edit_catalogs(self):
        response = self.as_user(self.user).post(reverse('propertytype-list'), {'name': 'Bodega'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.data['detail'], 'Solo un administrador puede modificar los catálogos.')
