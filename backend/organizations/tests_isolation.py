"""
Aislamiento entre corredoras (plan, secciones 4.4 y 6.1). La matriz recorre los ViewSets registrados
en el router: un usuario de la corredora A no lista, no lee, no edita ni borra nada de la corredora B,
y no puede referenciar sus registros en un alta. El test guardia hace fallar la suite si alguien
registra un ViewSet nuevo sin clasificarlo como "de la corredora" o como global.
"""
import uuid
from datetime import date

from django.contrib.auth import get_user_model
from django.test import TestCase, tag
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

from core.models import Bank, BankAccountType
from core.viewsets import GlobalCatalogViewSet
from documents.content import content_hash
from documents.models import IssuedDocument
from nua_backend.urls import router
from people.models import Person
from properties.models import Expense, Payment, Property, PropertyImage, PropertyType, Rental, RiskAssessment
from reconciliation.models import BankMovement, BankStatement
from .models import OrganizationKind
from .scoping import OrganizationScopedMixin
from .testing import default_town, make_member, make_organization

User = get_user_model()

# ViewSets que no son de la cartera, con la razón. Todo lo demás debe usar OrganizationScopedMixin.
NOT_ORGANIZATION_DATA = {
    'user': 'Cuentas: UserViewSet filtra por la corredora a mano (ver UserIsolationTests).',
    'notification': 'Avisos: cada usuario ve solo los suyos (filtra por request.user).',
}

# Una liquidación sin movimientos, con lo justo para armar su PDF.
EMPTY_SETTLEMENT = {
    'organization': {'name': 'X', 'rut': '1-9', 'address': 'Y', 'email': '', 'phone': ''}, 'issued_by': '',
    'landlord': {'name': 'D', 'rut': '1-9'}, 'account': {'bank': 'B', 'type': 'C', 'last_digits': '1'},
    'month_label': 'diciembre de 2025', 'issued_at': '2026-01-01T10:00-03:00', 'payments': [], 'expenses': [],
    'totals': {'rent': 0, 'late_fees': 0, 'commission': 0, 'expenses': 0}, 'total': 0,
}


def page(response):
    data = response.data
    return data['results'] if isinstance(data, dict) and 'results' in data else data


def build_portfolio(org, tag, agent=None, ruts=('11.111.111-1', '12.345.678-5'), rol_sii='0001-001'):
    """Una cartera completa en `org`: propietario, arrendatario, propiedad (a cargo de `agent`),
    contrato con cuotas, gasto, foto, evaluación de riesgo, un tipo de propiedad propio y una cartola con
    un abono por conciliar (del RUT del arrendatario, por el monto de la cuota)."""
    bank, account = Bank.objects.get_or_create(name='Banco Uno')[0], BankAccountType.objects.get_or_create(name='Vista')[0]
    common = dict(organization=org, email=f'{tag}@ejemplo.cl', phone='+56911111111', bank=bank,
                  bank_account_type=account, account_num='123')
    landlord = Person.objects.create(rut=ruts[0], name=f'Dueña {tag}', surname='Rojas', type='landlord', **common)
    tenant = Person.objects.create(rut=ruts[1], name=f'Arrendatario {tag}', surname='Soto', type='tenant', **common)
    own_type = PropertyType.objects.create(name=f'Tipo {tag}', organization=org)
    prop = Property.objects.create(street_name=f'Calle {tag}', num1='100', town=default_town(), landlord=landlord,
                                   property_type=own_type, size=50, price_clp=100_000_000, rol_sii=rol_sii,
                                   available=False, agent=agent)
    rental = Rental.objects.create(property=prop, tenant=tenant, price_clp=500_000, duration_months=12,
                                   start_date=date(2026, 1, 1))
    payment = Payment.objects.create(rental=rental, due_date=date(2026, 1, 1), amount=500_000)
    expense = Expense.objects.create(property=prop, description=f'Gasto {tag}', category='Otros', amount=10_000,
                                     date=date(2026, 1, 15))
    image = PropertyImage.objects.create(property=prop, image=f'properties/{tag}.jpg')
    assessment = RiskAssessment.objects.create(person=tenant, inputs={}, score=10, probability=0.1, level='bajo',
                                               rent_to_income=0.3, factors=[], recommendation='-', model_version='test')
    statement = BankStatement.objects.create(organization=org, file=f'statements/{tag}.csv',
                                             original_name=f'cartola-{tag}.csv', movements_count=1)
    movement = BankMovement.objects.create(statement=statement, row=2, date=date(2026, 1, 2), amount=500_000,
                                           description=f'Transferencia de {tag}', rut=tenant.rut,
                                           fingerprint=f'{tag}-1')
    document = IssuedDocument.objects.create(organization=org, kind='settlement', landlord=landlord,
                                             number=IssuedDocument.objects.filter(organization=org).count() + 1,
                                             month=date(2025, 12, 1), total=0, content=EMPTY_SETTLEMENT,
                                             content_hash=content_hash(EMPTY_SETTLEMENT))
    return {
        'person': landlord, 'landlord': landlord, 'tenant': tenant, 'propertytype': own_type, 'property': prop,
        'rental': rental, 'payment': payment, 'expense': expense, 'propertyimage': image,
        'risk-assessment': assessment, 'bank-statement': statement, 'bank-movement': movement,
        'document': document,
    }


class IsolationTestCase(TestCase):
    def setUp(self):
        self.org_a = make_organization('Corredora A')
        self.org_b = make_organization('Corredora B')
        self.a = build_portfolio(self.org_a, 'a')
        self.b = build_portfolio(self.org_b, 'b')
        self.master_a = make_member(self.org_a, 'master_a', role='MASTER')
        self.master_b = make_member(self.org_b, 'master_b', role='MASTER')
        self.client = APIClient()
        self.client.force_authenticate(self.master_a)

    @staticmethod
    def public_ids(portfolio):
        """Los identificadores públicos de la cartera (como texto, lo que va en el JSON)."""
        return {basename: str(obj.public_id) for basename, obj in portfolio.items()}


@tag('RF02')
class GuardTests(TestCase):
    def test_every_registered_viewset_is_classified(self):
        """Un ViewSet nuevo hace fallar este test hasta que use OrganizationScopedMixin o se declare global."""
        unclassified = [
            prefix for prefix, viewset, basename in router.registry
            if not issubclass(viewset, (OrganizationScopedMixin, GlobalCatalogViewSet))
            and basename not in NOT_ORGANIZATION_DATA
        ]
        self.assertEqual(unclassified, [], 'Clasifica estos ViewSets: OrganizationScopedMixin, GlobalCatalogViewSet '
                                           'o NOT_ORGANIZATION_DATA con su razón.')


@tag('RF02')
class ViewSetMatrixTests(IsolationTestCase):
    """Para cada ViewSet de la cartera registrado en el router (menos el Resumen, que va aparte)."""

    def scoped_viewsets(self):
        for prefix, viewset, basename in router.registry:
            if issubclass(viewset, OrganizationScopedMixin) and basename in self.b:
                yield basename, viewset

    def test_matrix_covers_all_scoped_viewsets_with_a_model(self):
        covered = {basename for basename, _ in self.scoped_viewsets()}
        scoped = {basename for _, viewset, basename in router.registry
                  if issubclass(viewset, OrganizationScopedMixin) and basename != 'dashboard-stats'}
        self.assertEqual(scoped - covered, set(), 'Agrega estos basenames a build_portfolio().')

    def test_list_never_includes_another_organizations_records(self):
        for basename, _ in self.scoped_viewsets():
            response = self.client.get(reverse(f'{basename}-list'))
            self.assertEqual(response.status_code, status.HTTP_200_OK, basename)
            ids = {row['id'] for row in page(response)}
            self.assertIn(str(self.a[basename].public_id), ids, basename)
            self.assertNotIn(str(self.b[basename].public_id), ids, basename)

    def test_another_organizations_record_is_not_found(self):
        for basename, viewset in self.scoped_viewsets():
            url = reverse(f'{basename}-detail', args=[self.b[basename].public_id])
            response = self.client.get(url)
            self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND, basename)
            # El mismo 404 que un registro que no existe o un id entero (core/public_ids.py).
            for missing in (uuid.uuid4(), self.a[basename].pk):
                other = self.client.get(reverse(f'{basename}-detail', args=[missing]))
                self.assertEqual((other.status_code, other.data), (response.status_code, response.data), basename)
            if hasattr(viewset, 'partial_update'):
                self.assertEqual(self.client.patch(url, {}, format='json').status_code,
                                 status.HTTP_404_NOT_FOUND, basename)
            if hasattr(viewset, 'destroy'):
                self.assertEqual(self.client.delete(url).status_code, status.HTTP_404_NOT_FOUND, basename)
        # Nada de la corredora B se borró ni cambió.
        self.assertTrue(Property.objects.filter(pk=self.b['property'].pk).exists())
        self.assertTrue(Payment.objects.filter(pk=self.b['payment'].pk).exists())

    def test_references_to_another_organization_are_rejected_like_missing_ones(self):
        """Un id ajeno da el mismo error que uno inexistente (does_not_exist), así no sirve de oráculo."""
        a, b = self.public_ids(self.a), self.public_ids(self.b)
        cases = [
            ('property-list', 'landlord', b['landlord'], self.a['landlord'].pk, {
                'street_name': 'Nueva', 'num1': '1', 'town': default_town().pk,
                'property_type': a['propertytype'], 'size': 40, 'price_clp': 1}),
            ('property-list', 'property_type', b['propertytype'], self.a['propertytype'].pk, {
                'street_name': 'Nueva', 'num1': '1', 'town': default_town().pk,
                'landlord': a['landlord'], 'size': 40, 'price_clp': 1}),
            ('rental-list', 'tenant', b['tenant'], self.a['tenant'].pk, {
                'property': a['property'], 'price_clp': 1, 'duration_months': 1, 'start_date': '2026-02-01'}),
            ('rental-list', 'property', b['property'], self.a['property'].pk, {
                'tenant': a['tenant'], 'price_clp': 1, 'duration_months': 1, 'start_date': '2026-02-01'}),
            ('expense-list', 'property', b['property'], self.a['property'].pk, {
                'description': 'x', 'category': 'Otros', 'amount': 1, 'date': '2026-01-01'}),
            ('payment-list', 'rental', b['rental'], self.a['rental'].pk, {'due_date': '2026-03-01', 'amount': 1}),
            ('propertyimage-list', 'property', b['property'], self.a['property'].pk, {}),
            ('risk-assessment-list', 'person', b['tenant'], self.a['tenant'].pk, {'inputs': {}}),
        ]
        # Ajeno, inexistente o el id entero de uno propio: el mismo "no existe".
        for url_name, field, foreign_id, own_pk, payload in cases:
            for value in (foreign_id, str(uuid.uuid4()), own_pk):
                response = self.client.post(reverse(url_name), {**payload, field: value}, format='json')
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, (url_name, field))
                self.assertEqual(response.data[field][0].code, 'does_not_exist', (url_name, field, value))

    def test_filters_by_another_organizations_record_behave_like_missing_ones(self):
        for url, param, key in (('payment-list', 'rental', 'rental'), ('expense-list', 'property', 'property'),
                                ('rental-list', 'tenant', 'tenant')):
            own = self.client.get(reverse(url), {param: str(self.a[key].public_id)})
            self.assertEqual(own.status_code, status.HTTP_200_OK, url)
            foreign = self.client.get(reverse(url), {param: str(self.b[key].public_id)})
            for missing in (str(uuid.uuid4()), self.a[key].pk):
                response = self.client.get(reverse(url), {param: missing})
                self.assertEqual(foreign.status_code, response.status_code, url)
            self.assertEqual(foreign.status_code, status.HTTP_400_BAD_REQUEST, url)

    def test_created_records_belong_to_the_users_organization(self):
        response = self.client.post(reverse('landlord-list'), {
            'rut': '9.876.543-3', 'name': 'Nueva', 'surname': 'Dueña', 'email': 'n@ejemplo.cl', 'phone': '1',
            'bank': Bank.objects.first().pk, 'bank_account_type': BankAccountType.objects.first().pk,
            'account_num': '1', 'organization': self.org_b.pk,  # se ignora: la corredora sale del usuario
        }, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(Person.objects.get(public_id=response.data['id']).organization, self.org_a)

    def test_new_rental_and_its_installments_belong_to_the_organization(self):
        prop = self.a['property']
        prop.available = True
        prop.save()
        Rental.objects.filter(property=prop).update(active=False)
        response = self.client.post(reverse('rental-list'), {
            'property': str(prop.public_id), 'tenant': str(self.a['tenant'].public_id), 'price_clp': 400_000, 'duration_months': 3,
            'start_date': '2026-05-01'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        rental = Rental.objects.get(public_id=response.data['id'])
        self.assertEqual(rental.organization, self.org_a)
        self.assertEqual(set(rental.payments.values_list('organization_id', flat=True)), {self.org_a.pk})


@tag('RF02')
class AggregatesIsolationTests(IsolationTestCase):
    def test_dashboard_counts_only_the_users_organization(self):
        Property.objects.create(street_name='Otra B', num1='2', town=default_town(), landlord=self.b['landlord'],
                                property_type=self.b['propertytype'], size=30, price_clp=1)
        kpis = self.client.get(reverse('dashboard-stats-list')).data['kpis']
        self.assertEqual((kpis['total_properties'], kpis['total_landlords'], kpis['total_tenants']), (1, 1, 1))

    def test_summaries_count_only_the_users_organization(self):
        self.assertEqual(self.client.get(reverse('property-summary')).data['all']['count'], 1)
        self.assertEqual(self.client.get(reverse('rental-summary')).data['all']['count'], 1)
        people = self.client.get(reverse('person-summary')).data
        self.assertEqual((people['landlords'], people['tenants']), (1, 1))
        landlords = self.client.get(reverse('property-filters')).data['landlords']
        self.assertEqual([p['id'] for p in landlords], [str(self.a['landlord'].public_id)])

    def test_property_type_usage_counts_only_the_users_properties(self):
        shared = PropertyType.objects.create(name='Global')
        for key in ('a', 'b'):
            prop = getattr(self, key)['property']
            prop.property_type = shared
            prop.save()
        types = {t['name']: t for t in self.client.get(reverse('propertytype-list')).data}
        self.assertEqual(types['Global']['properties_count'], 1)
        self.assertTrue(types['Global']['is_global'])
        self.assertNotIn('Tipo b', types)


@tag('RF02')
class UniquenessPerOrganizationTests(IsolationTestCase):
    def test_same_rut_in_two_organizations_is_allowed(self):
        # B ya tiene a 11.111.111-1 como propietario: en A también se puede (y A ya lo tiene).
        response = self.client.post(reverse('tenant-list'), {
            'rut': '11.111.111-1', 'name': 'Ana', 'surname': 'Rojas', 'email': 'a@ejemplo.cl', 'phone': '1',
            'bank': Bank.objects.first().pk, 'bank_account_type': BankAccountType.objects.first().pk,
            'account_num': '1'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        duplicate = self.client.post(reverse('landlord-list'), {
            'rut': '11.111.111-1', 'name': 'Ana', 'surname': 'Rojas', 'email': 'a@ejemplo.cl', 'phone': '1',
            'bank': Bank.objects.first().pk, 'bank_account_type': BankAccountType.objects.first().pk,
            'account_num': '1'}, format='json')
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(duplicate.data['rut'], ['Ya existe un propietario registrado con este RUT.'])

    def test_rol_sii_is_unique_only_within_the_organization(self):
        payload = {'street_name': 'Nueva', 'num1': '1', 'town': default_town().pk, 'landlord': str(self.a['landlord'].public_id),
                   'property_type': str(self.a['propertytype'].public_id), 'size': 40, 'price_clp': 1}
        # 0001-001 lo usan A y B (setUp): en A se rechaza con un mensaje que no menciona a B.
        duplicate = self.client.post(reverse('property-list'), {**payload, 'rol_sii': '0001-001'}, format='json')
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(duplicate.data['rol_sii'], ['Ya hay una propiedad con este rol SII en tu corredora.'])
        other = self.client.post(reverse('property-list'), {**payload, 'rol_sii': '0001-002'}, format='json')
        self.assertEqual(other.status_code, status.HTTP_201_CREATED, other.data)

    def test_mixing_organizations_in_the_model_raises(self):
        """Respaldo de integridad: aunque se salte la API, un contrato no mezcla corredoras."""
        with self.assertRaises(ValueError):
            Rental.objects.create(property=self.a['property'], tenant=self.b['tenant'], price_clp=1,
                                  duration_months=1, start_date=date(2026, 1, 1))


@tag('RF02')
class MembershipTests(IsolationTestCase):
    def test_user_without_organization_gets_403(self):
        for user in (User.objects.create_superuser('root', email='root@ejemplo.cl', password='R00t!pass'),
                     User.objects.create_user('staff', email='staff@ejemplo.cl', password='St4ff!pass', platform_role='OWNER')):
            self.client.force_authenticate(user)
            for url in (reverse('property-list'), reverse('user-me'), reverse('organization'), reverse('bank-list')):
                response = self.client.get(url)
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN, url)
            self.assertEqual(response.data['detail'], 'Tu cuenta no pertenece a ninguna corredora.')


@tag('RF02')
class UserIsolationTests(IsolationTestCase):
    def test_team_lists_and_manages_only_the_organizations_accounts(self):
        usernames = {u['username'] for u in self.client.get(reverse('user-list')).data['results']}
        self.assertEqual(usernames, {'master_a'})
        url = reverse('user-detail', args=[self.master_b.public_id])
        self.assertEqual(self.client.get(url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.patch(url, {'first_name': 'X'}, format='json').status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_404_NOT_FOUND)

    def test_superuser_does_not_manage_another_organization(self):
        root = User.objects.create_superuser('root', email='root@ejemplo.cl', password='R00t!pass', organization=self.org_a)
        self.client.force_authenticate(root)
        self.assertEqual(self.client.get(reverse('user-detail', args=[self.master_b.public_id])).status_code,
                         status.HTTP_404_NOT_FOUND)

    def test_new_account_goes_to_the_creators_organization(self):
        response = self.client.post(reverse('user-list'), {
            'email': 'nueva@ejemplo.cl', 'password': 'Nu3va!clave', 'role': 'USER', 'rut': '9876543-3'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        user = User.objects.get(email='nueva@ejemplo.cl')
        self.assertEqual((user.organization, user.rut), (self.org_a, '9.876.543-3'))

    def test_member_rut_is_unique_within_the_organization(self):
        make_member(self.org_b, 'b2', rut='9.876.543-3')  # en otra corredora no choca
        self.client.post(reverse('user-list'), {'email': 'u1@ejemplo.cl', 'password': 'Nu3va!clave',
                                                'rut': '9876543-3'}, format='json')
        duplicate = self.client.post(reverse('user-list'), {'email': 'u2@ejemplo.cl', 'password': 'Nu3va!clave',
                                                            'rut': '9.876.543-3'}, format='json')
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(duplicate.data['rut'], ['Ya hay una cuenta con este RUT en tu corredora.'])

    def test_me_includes_the_organization(self):
        me = self.client.get(reverse('user-me')).data
        organization = {key: me['organization'][key] for key in ('id', 'kind', 'display_name', 'property_access', 'access')}
        self.assertEqual(organization, {'id': str(self.org_a.public_id), 'kind': 'legal', 'display_name': 'Corredora A',
                                        'property_access': 'all', 'access': 'full'})


@tag('RF02')
class OrganizationEndpointTests(IsolationTestCase):
    def test_every_member_reads_their_organization(self):
        guest = make_member(self.org_a, 'invitada', role='GUEST')
        self.client.force_authenticate(guest)
        data = self.client.get(reverse('organization')).data
        self.assertEqual((data['id'], data['kind'], data['legal_display']), (str(self.org_a.public_id), 'legal', 'Corredora A SpA'))
        self.assertEqual(data['town_detail']['id'], self.org_a.town_id)

    def test_only_titular_and_admins_edit_it(self):
        self.client.force_authenticate(make_member(self.org_a, 'corredora', role='USER'))
        response = self.client.patch(reverse('organization'), {'display_name': 'Otra'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_authenticate(make_member(self.org_a, 'admin_a', role='ADMIN'))
        response = self.client.patch(reverse('organization'), {'display_name': 'Fuentes Propiedades',
                                                                'unit': 'oficina 503'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.org_a.refresh_from_db()
        self.assertEqual((self.org_a.display_name, self.org_a.unit), ('Fuentes Propiedades', 'oficina 503'))

    def test_legal_identity_is_read_only(self):
        rut, legal_name = self.org_a.rut, self.org_a.legal_name
        response = self.client.patch(reverse('organization'), {'rut': '11.111.111-1', 'kind': 'natural',
                                                                'legal_name': 'Otra SpA'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.org_a.refresh_from_db()
        self.assertEqual((self.org_a.rut, self.org_a.kind, self.org_a.legal_name), (rut, 'legal', legal_name))

    def test_legal_organization_requires_its_fields(self):
        response = self.client.patch(reverse('organization'), {'business_activity': ' ', 'legal_representative_name': ''},
                                     format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {'business_activity', 'legal_representative_name'})
        self.assertEqual(self.client.patch(reverse('organization'), {'street': ''}, format='json').status_code,
                         status.HTTP_400_BAD_REQUEST)

    def test_natural_organization_does_not_need_activity_or_representative(self):
        natural = make_organization('Marcela Tapia Propiedades', kind=OrganizationKind.NATURAL)
        self.client.force_authenticate(make_member(natural, 'marcela', role='MASTER'))
        response = self.client.patch(reverse('organization'), {'business_activity': ''}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data['legal_display'], 'Marcela Tapia Godoy')

    def test_kind_fields_are_enforced_by_the_database(self):
        from django.db import IntegrityError, transaction

        with self.assertRaises(IntegrityError), transaction.atomic():
            make_organization('Sin razón social', legal_name='')
