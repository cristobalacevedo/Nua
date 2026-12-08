"""
La RLS de PostgreSQL aísla por sí sola (anexos/plan-pruebas-automatizadas.md, sección 5.1, punto 2).

El aislamiento tiene dos capas: el filtro de la app (organizations/scoping.py) y la RLS. Aquí se apaga la
primera (scope_queryset devuelve todo) y la API se usa como `nua_app`, con un token real que fija la
corredora en la transacción: lo que la API muestra, acepta y crea lo decide solo la base de datos. El
control (sin la RLS) confirma que el filtro de verdad quedó apagado.
"""
import uuid
from unittest import mock

from django.db import transaction
from django.test import TestCase, tag
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from nua_backend.urls import router
from people.models import Person
from properties.models import Property
from .rls import app_role
from .scoping import OrganizationScopedMixin
from .testing import default_town, make_member, make_organization
from .tests_isolation import build_portfolio, page


def without_app_filter():
    """La capa de la app apagada: el queryset sale sin filtrar por corredora."""
    return mock.patch('organizations.scoping.scope_queryset', lambda queryset, organization_id: queryset)


@tag('integration', 'RF02')
class RowLevelSecurityAloneTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org_a = make_organization('Corredora A')
        cls.org_b = make_organization('Corredora B')
        cls.a = build_portfolio(cls.org_a, 'a')
        cls.b = build_portfolio(cls.org_b, 'b', ruts=('13.456.789-9', '7.654.321-6'), rol_sii='0002-002')
        cls.master_a = make_member(cls.org_a, 'master_a', role='MASTER')

    def setUp(self):
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(self.master_a).access_token}')
        patcher = without_app_filter()
        patcher.start()
        self.addCleanup(patcher.stop)
        uf = mock.patch('core.uf_utils.get_uf_value', return_value=40000.0)
        uf.start()
        self.addCleanup(uf.stop)

    def scoped(self):
        for _, viewset, basename in router.registry:
            if issubclass(viewset, OrganizationScopedMixin) and basename in self.b:
                yield basename, viewset

    def write(self, method, url, data=None):
        with transaction.atomic():
            response = getattr(self.client, method)(url, data or {}, format='json')
            transaction.set_rollback(True)
        return response

    def test_control_without_the_rls_the_other_organization_shows_up(self):
        """Sin la RLS (conexión de superusuario) y sin el filtro de la app, se ve todo: el parche funciona."""
        ids = {row['id'] for row in page(self.client.get(reverse('property-list')))}
        self.assertIn(str(self.b['property'].public_id), ids)

    def test_lists_only_show_the_own_organization(self):
        with app_role():
            for basename, _ in self.scoped():
                with self.subTest(basename):
                    response = self.client.get(reverse(f'{basename}-list'))
                    self.assertEqual(response.status_code, 200, response.data)
                    ids = {row['id'] for row in page(response)}
                    self.assertIn(str(self.a[basename].public_id), ids)
                    self.assertNotIn(str(self.b[basename].public_id), ids)

    def test_another_organizations_records_are_not_found_nor_changed(self):
        with app_role():
            for basename, viewset in self.scoped():
                url = reverse(f'{basename}-detail', args=[self.b[basename].public_id])
                with self.subTest(basename):
                    self.assertEqual(self.client.get(url).status_code, 404)
                    if hasattr(viewset, 'partial_update'):
                        self.assertEqual(self.write('patch', url).status_code, 404)
                    if hasattr(viewset, 'destroy'):
                        self.assertEqual(self.write('delete', url).status_code, 404)
        self.assertTrue(Property.objects.filter(pk=self.b['property'].pk).exists())

    def test_a_reference_to_another_organization_is_rejected_like_a_missing_one(self):
        payload = {'street_name': 'Nueva', 'num1': '1', 'town': default_town().pk, 'size': 40, 'price_clp': 1,
                   'property_type': str(self.a['propertytype'].public_id)}
        with app_role():
            foreign = self.write('post', reverse('property-list'),
                                 {**payload, 'landlord': str(self.b['landlord'].public_id)})
            missing = self.write('post', reverse('property-list'), {**payload, 'landlord': str(uuid.uuid4())})
        self.assertEqual(foreign.status_code, 400, foreign.data)
        self.assertEqual(foreign.data['landlord'], missing.data['landlord'])

    def test_summaries_count_only_the_own_organization(self):
        with app_role():
            self.assertEqual(self.client.get(reverse('property-list')).data['count'], 1)
            self.assertEqual(self.client.get(reverse('dashboard-stats-list')).status_code, 200)
            summary = self.client.get(reverse('property-summary')).data
        self.assertEqual(summary['all']['count'], 1, summary)

    def test_what_is_created_lands_in_the_own_organization(self):
        contact = {'email': 'nueva@ejemplo.cl', 'phone': '+56922222222', 'account_num': '456',
                   'bank': self.a['person'].bank_id, 'bank_account_type': self.a['person'].bank_account_type_id}
        with app_role():
            created = self.client.post(reverse('landlord-list'),
                                       {'rut': '9.876.543-3', 'name': 'Nueva', 'surname': 'Dueña', **contact},
                                       format='json')
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(Person.objects.get(public_id=created.data['id']).organization_id, self.org_a.pk)
