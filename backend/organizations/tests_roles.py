"""
Fase 2 del plan de la consola: roles en la cartera, visibilidad por corredor (secciones 4.2 y 4.5),
corredor a cargo, titular único y persona natural. Las matrices recorren los ViewSets registrados en
el router, igual que las de aislamiento entre corredoras.
"""
import uuid

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.test import TestCase, tag
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from core.models import Bank, BankAccountType
from nua_backend.urls import router
from people.models import Person
from properties.models import Property
from .models import OrganizationKind, PropertyAccess
from .scoping import OrganizationScopedMixin
from .testing import default_town, make_member, make_organization
from .tests_isolation import build_portfolio, page

User = get_user_model()

# Recursos que cuelgan de una propiedad o de sus personas (los tipos de propiedad son de toda la corredora).
AGENT_SCOPED = ('person', 'landlord', 'tenant', 'property', 'rental', 'payment', 'expense', 'propertyimage',
                'risk-assessment')


def person_payload(rut, **extra):
    return {'rut': rut, 'name': 'Nueva', 'surname': 'Persona', 'email': 'n@ejemplo.cl', 'phone': '1',
            'bank': Bank.objects.first().pk, 'bank_account_type': BankAccountType.objects.first().pk,
            'account_num': '1', **extra}


class TeamTestCase(TestCase):
    """Una corredora jurídica en modo "solo las propias" con titular, administrador, supervisor, dos
    corredores (cada uno con su cartera) e invitado."""

    def setUp(self):
        self.org = make_organization('Fuentes Propiedades', property_access=PropertyAccess.ASSIGNED)
        self.titular = make_member(self.org, 'titular', role='MASTER', last_login=timezone.now())
        self.admin = make_member(self.org, 'admin', role='ADMIN', last_login=timezone.now())
        self.supervisor = make_member(self.org, 'supervisor', role='SUPERUSER')
        self.c1 = make_member(self.org, 'corredor1', role='USER', last_login=timezone.now())
        self.c2 = make_member(self.org, 'corredor2', role='USER')
        self.guest = make_member(self.org, 'invitada', role='GUEST')
        self.p1 = build_portfolio(self.org, 'c1', agent=self.c1)
        self.p2 = build_portfolio(self.org, 'c2', agent=self.c2, ruts=('9.876.543-3', '7.654.321-6'), rol_sii='0002-002')
        self.client = APIClient()

    def as_user(self, user):
        self.client.force_authenticate(user)
        return self.client

    def scoped_viewsets(self):
        for prefix, viewset, basename in router.registry:
            if issubclass(viewset, OrganizationScopedMixin) and basename in AGENT_SCOPED:
                yield basename, viewset


@tag('RF01', 'RF02')
class VisibilityMatrixTests(TeamTestCase):
    def test_in_assigned_mode_a_broker_does_not_see_another_brokers_records(self):
        client = self.as_user(self.c1)
        for basename, viewset in self.scoped_viewsets():
            ids = {row['id'] for row in page(client.get(reverse(f'{basename}-list')))}
            self.assertIn(str(self.p1[basename].public_id), ids, basename)
            self.assertNotIn(str(self.p2[basename].public_id), ids, basename)
            url = reverse(f'{basename}-detail', args=[self.p2[basename].public_id])
            self.assertEqual(client.get(url).status_code, status.HTTP_404_NOT_FOUND, basename)
            if hasattr(viewset, 'partial_update'):
                self.assertEqual(client.patch(url, {}, format='json').status_code, status.HTTP_404_NOT_FOUND, basename)

    def test_a_broker_cannot_reference_another_brokers_records(self):
        client = self.as_user(self.c1)
        response = client.post(reverse('rental-list'), {
            'property': str(self.p1['property'].public_id), 'tenant': str(self.p2['tenant'].public_id), 'price_clp': 1,
            'duration_months': 1, 'start_date': '2026-02-01'}, format='json')
        self.assertEqual(response.data['tenant'][0].code, 'does_not_exist')
        response = client.post(reverse('expense-list'), {'property': str(self.p2['property'].public_id), 'description': 'x',
                                                        'category': 'Otros', 'amount': 1, 'date': '2026-01-01'}, format='json')
        self.assertEqual(response.data['property'][0].code, 'does_not_exist')

    def test_everyone_else_sees_the_whole_portfolio(self):
        for user in (self.titular, self.admin, self.supervisor, self.guest):
            ids = {row['id'] for row in page(self.as_user(user).get(reverse('property-list')))}
            self.assertEqual(ids, {str(self.p1['property'].public_id), str(self.p2['property'].public_id)}, user.username)

    def test_in_all_mode_brokers_see_everything(self):
        self.org.property_access = PropertyAccess.ALL
        self.org.save()
        self.c1.refresh_from_db()
        ids = {row['id'] for row in page(self.as_user(self.c1).get(reverse('property-list')))}
        self.assertEqual(ids, {str(self.p1['property'].public_id), str(self.p2['property'].public_id)})

    def test_dashboard_and_summaries_count_only_what_the_broker_sees(self):
        client = self.as_user(self.c1)
        kpis = client.get(reverse('dashboard-stats-list')).data['kpis']
        self.assertEqual((kpis['total_properties'], kpis['total_landlords'], kpis['total_tenants']), (1, 1, 1))
        self.assertEqual(client.get(reverse('property-summary')).data['all']['count'], 1)
        self.assertEqual(client.get(reverse('rental-summary')).data['all']['count'], 1)

    def test_people_registered_by_the_broker_are_visible_before_having_a_property(self):
        response = self.as_user(self.c1).post(reverse('landlord-list'), person_payload('5.126.663-3'), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(Person.objects.get(public_id=response.data['id']).created_by, self.c1)
        self.assertEqual(self.client.get(reverse('landlord-detail', args=[response.data['id']])).status_code, status.HTTP_200_OK)
        self.assertEqual(self.as_user(self.c2).get(reverse('landlord-detail', args=[response.data['id']])).status_code,
                         status.HTTP_404_NOT_FOUND)

    def test_rut_of_another_brokers_client_says_it_is_registered_in_the_organization(self):
        response = self.as_user(self.c1).post(reverse('landlord-list'), person_payload('9.876.543-3'), format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['rut'], ['Este RUT ya está registrado en la corredora. '
                                                'Pide a un administrador que te lo asigne.'])

    def test_dashboard_filter_by_agent_for_those_who_see_everything(self):
        client = self.as_user(self.titular)
        everything = client.get(reverse('dashboard-stats-list')).data
        self.assertEqual(everything['kpis']['total_properties'], 2)
        only_c2 = client.get(reverse('dashboard-stats-list'), {'agent': str(self.c2.public_id)}).data
        self.assertEqual((only_c2['kpis']['total_properties'], only_c2['agent']), (1, str(self.c2.public_id)))
        other_org = make_member(make_organization('Otra'), 'ajeno')
        self.assertEqual(client.get(reverse('dashboard-stats-list'), {'agent': str(other_org.public_id)}).status_code,
                         status.HTTP_400_BAD_REQUEST)


@tag('RF01')
class RolePolicyTests(TeamTestCase):
    def test_guest_only_reads_the_portfolio(self):
        client = self.as_user(self.guest)
        for basename, viewset in self.scoped_viewsets():
            self.assertEqual(client.get(reverse(f'{basename}-list')).status_code, status.HTTP_200_OK, basename)
            response = client.post(reverse(f'{basename}-list'), {}, format='json')
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN, basename)
            self.assertEqual(response.data['detail'], 'Tu rol es Invitado: solo puedes consultar.')
            if hasattr(viewset, 'destroy'):
                url = reverse(f'{basename}-detail', args=[self.p1[basename].public_id])
                self.assertEqual(client.delete(url).status_code, status.HTTP_403_FORBIDDEN, basename)
        # Su propia cuenta sí la edita.
        self.assertEqual(client.patch(reverse('user-me'), {'first_name': 'Camila'}, format='json').status_code,
                         status.HTTP_200_OK)

    def test_profile_permissions_by_role(self):
        def permissions(user):
            return self.as_user(user).get(reverse('user-me')).data['permissions']

        self.assertEqual(permissions(self.c1)['see_all_properties'], False)
        self.assertEqual(permissions(self.c1)['assign_agents'], False)
        self.assertEqual(permissions(self.supervisor)['assign_agents'], True)
        self.assertEqual(permissions(self.supervisor)['manage_users'], False)
        self.assertEqual(permissions(self.guest)['write_portfolio'], False)
        self.assertEqual(permissions(self.guest)['see_all_properties'], True)


@tag('RF01')
class AgentTests(TeamTestCase):
    def property_payload(self, **extra):
        return {'street_name': 'Nueva', 'num1': '1', 'town': default_town().pk, 'landlord': str(self.p1['landlord'].public_id),
                'property_type': str(self.p1['propertytype'].public_id), 'size': 40, 'price_clp': 1, **extra}

    def test_new_property_stays_with_its_creator(self):
        response = self.as_user(self.c1).post(reverse('property-list'), self.property_payload(), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data['agent'], str(self.c1.public_id))
        self.assertEqual(response.data['agent_detail']['id'], str(self.c1.public_id))

    def test_a_broker_cannot_give_a_property_to_someone_else(self):
        response = self.as_user(self.c1).post(reverse('property-list'), self.property_payload(agent=str(self.c2.public_id)),
                                              format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        response = self.client.patch(reverse('property-detail', args=[self.p1['property'].public_id]), {'agent': str(self.c2.public_id)},
                                     format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_admins_choose_the_agent_but_never_a_guest(self):
        client = self.as_user(self.admin)
        response = client.post(reverse('property-list'), self.property_payload(agent=str(self.c2.public_id)), format='json')
        self.assertEqual((response.status_code, response.data['agent']), (status.HTTP_201_CREATED, str(self.c2.public_id)))
        response = client.post(reverse('property-list'), self.property_payload(agent=str(self.guest.public_id)), format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_bulk_reassignment(self):
        url = reverse('property-assign-agent')
        payload = {'properties': [str(self.p1['property'].public_id)], 'agent': str(self.c2.public_id)}
        self.assertEqual(self.as_user(self.c1).post(url, payload, format='json').status_code, status.HTTP_403_FORBIDDEN)
        response = self.as_user(self.supervisor).post(url, payload, format='json')
        self.assertEqual(response.data, {'updated': 1, 'agent': str(self.c2.public_id)})
        self.assertEqual(Property.objects.get(pk=self.p1['property'].pk).agent, self.c2)
        # Ahora el corredor 1 ya no la ve.
        self.assertEqual(self.as_user(self.c1).get(reverse('property-detail', args=[self.p1['property'].public_id])).status_code,
                         status.HTTP_404_NOT_FOUND)
        bad_agent = self.as_user(self.admin).post(url, {'properties': [str(self.p1['property'].public_id)],
                                                        'agent': str(self.guest.public_id)}, format='json')
        self.assertEqual(bad_agent.status_code, status.HTTP_400_BAD_REQUEST)
        other = build_portfolio(make_organization('Otra'), 'otra')
        # Una propiedad ajena, una que no existe y el id entero de una propia responden lo mismo.
        for value in (str(other['property'].public_id), str(uuid.uuid4()), self.p1['property'].pk):
            response = self.client.post(url, {'properties': [value], 'agent': str(self.c1.public_id)}, format='json')
            self.assertEqual((response.status_code, response.data), (status.HTTP_400_BAD_REQUEST,
                                                                     {'properties': 'Alguna propiedad no existe.'}))

    def test_filters_by_agent_and_unassigned(self):
        unassigned = Property.objects.create(street_name='Sin', num1='1', town=default_town(), landlord=self.p1['landlord'],
                                             property_type=self.p1['propertytype'], size=30, price_clp=1)
        client = self.as_user(self.admin)
        ids = {row['id'] for row in page(client.get(reverse('property-list'), {'agent': str(self.c2.public_id)}))}
        self.assertEqual(ids, {str(self.p2['property'].public_id)})
        ids = {row['id'] for row in page(client.get(reverse('property-list'), {'agent__isnull': 'true'}))}
        self.assertEqual(ids, {str(unassigned.public_id)})
        self.assertEqual(client.get(reverse('organization')).data['unassigned_properties'], 1)
        # El resumen cuenta las sin corredor y se filtra por corredor a cargo.
        summary = client.get(reverse('property-summary')).data
        self.assertEqual(summary['unassigned']['count'], 1)
        summary = client.get(reverse('property-summary'), {'agent': str(self.c2.public_id)}).data
        self.assertEqual((summary['all']['count'], summary['unassigned']['count']), (1, 0))
        self.assertEqual(client.get(reverse('property-summary'), {'agent': 'x'}).status_code, status.HTTP_400_BAD_REQUEST)
        # Sin corredor a cargo, en "solo las propias" el corredor no la ve.
        ids = {row['id'] for row in page(self.as_user(self.c1).get(reverse('property-list')))}
        self.assertNotIn(str(unassigned.public_id), ids)

    def test_an_account_with_properties_is_not_deleted_until_they_are_reassigned(self):
        response = self.as_user(self.titular).delete(reverse('user-detail', args=[self.c1.public_id]))
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['detail'], 'Reasigna sus 1 propiedad antes de eliminar la cuenta.')
        team = {u['username']: u['assigned_properties'] for u in self.client.get(reverse('user-list')).data['results']}
        self.assertEqual((team['corredor1'], team['invitada']), (1, 0))

    def test_access_mode_is_edited_by_titular_and_admins(self):
        response = self.as_user(self.c1).patch(reverse('organization'), {'property_access': 'all'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        response = self.as_user(self.admin).patch(reverse('organization'), {'property_access': 'all'}, format='json')
        self.assertEqual(response.data['property_access'], 'all')


@tag('RF01')
class TitularTests(TeamTestCase):
    def test_database_allows_one_titular_per_organization(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            User.objects.filter(pk=self.admin.pk).update(role='MASTER')

    def test_titular_transfers_to_an_active_member_and_becomes_admin(self):
        url = reverse('organization-transfer-ownership')
        client = self.as_user(self.titular)
        wrong = client.post(url, {'new_titular': str(self.c1.public_id), 'password': 'mala'}, format='json')
        self.assertEqual(wrong.data['password'], ['La contraseña no es correcta.'])
        pending = client.post(url, {'new_titular': str(self.c2.public_id), 'password': 'Cl4ve!segura'}, format='json')
        self.assertEqual(pending.status_code, status.HTTP_400_BAD_REQUEST)  # nunca ha ingresado
        ok = client.post(url, {'new_titular': str(self.c1.public_id), 'password': 'Cl4ve!segura'}, format='json')
        self.assertEqual(ok.status_code, status.HTTP_200_OK, ok.data)
        self.titular.refresh_from_db()
        self.c1.refresh_from_db()
        self.assertEqual((self.titular.role, self.c1.role), ('ADMIN', 'MASTER'))

    def test_only_the_titular_transfers(self):
        response = self.as_user(self.admin).post(reverse('organization-transfer-ownership'),
                                                 {'new_titular': str(self.c1.public_id), 'password': 'Cl4ve!segura'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_titular_cannot_be_edited_or_deleted_from_the_team(self):
        root = User.objects.create_superuser('root', email='root@ejemplo.cl', password='R00t!pass', organization=self.org)
        client = self.as_user(root)
        url = reverse('user-detail', args=[self.titular.public_id])
        self.assertEqual(client.patch(url, {'role': 'ADMIN'}, format='json').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(client.delete(url).status_code, status.HTTP_403_FORBIDDEN)


@tag('RF01')
class NaturalPersonTests(TestCase):
    def setUp(self):
        self.org = make_organization('Marcela Tapia Propiedades', kind=OrganizationKind.NATURAL)
        self.marcela = make_member(self.org, 'marcela', role='MASTER', rut=self.org.rut)
        self.client = APIClient()
        self.client.force_authenticate(self.marcela)

    def test_a_natural_person_has_a_single_user(self):
        response = self.client.post(reverse('user-list'), {'email': 'asistente@ejemplo.cl', 'rut': '9.876.543-3',
                                                           'password': 'Asist3nte!'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertIn('tu cuenta tiene un solo usuario', response.data['detail'])
        with self.assertRaises(ValueError):
            make_member(self.org, 'asistente')

    def test_the_users_rut_is_the_organizations(self):
        response = self.client.patch(reverse('user-me'), {'rut': '9.876.543-3'}, format='json')
        self.assertEqual(response.data['rut'], ['En una corredora persona natural, tu RUT es el de la corredora.'])

    def test_no_team_no_access_modes_no_agents(self):
        permissions = self.client.get(reverse('user-me')).data['permissions']
        self.assertEqual((permissions['manage_users'], permissions['assign_agents'], permissions['transfer_ownership']),
                         (False, False, False))
        response = self.client.patch(reverse('organization'), {'property_access': 'assigned'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        response = self.client.post(reverse('organization-transfer-ownership'),
                                    {'new_titular': str(self.marcela.public_id), 'password': 'Cl4ve!segura'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_her_properties_are_hers(self):
        portfolio = build_portfolio(self.org, 'm', agent=self.marcela)
        ids = {row['id'] for row in page(self.client.get(reverse('property-list')))}
        self.assertEqual(ids, {str(portfolio['property'].public_id)})


@tag('RF01')
class AgentsListTests(TeamTestCase):
    def test_every_member_lists_who_can_have_properties(self):
        for user in (self.c1, self.guest, self.titular):
            agents = self.as_user(user).get(reverse('user-agents')).data
            self.assertEqual({a['id'] for a in agents},
                             {str(u.public_id) for u in (self.titular, self.admin, self.supervisor, self.c1, self.c2)})
            self.assertEqual(set(agents[0]), {'id', 'full_name', 'role'})
