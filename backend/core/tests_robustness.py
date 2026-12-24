"""
Robustez de la API (anexos/plan-pruebas-automatizadas.md, sección 5.1, puntos 9 y 10).

- Cuerpos generados por hypothesis (tipos cambiados, números enormes, texto con caracteres raros, listas y
  objetos donde va un valor) contra los endpoints que escriben: la API responde 4xx, nunca 500.
- JSON malformado y otro tipo de contenido: 400 y 415.
- N+1 en todas las listas: el número de consultas no crece con la cantidad de registros.
"""
from unittest import mock

from django.db import connection
from django.test import TestCase, tag
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from hypothesis import given, settings, strategies as st
from hypothesis.extra.django import TestCase as HypothesisTestCase
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from core.models import Notification
from organizations.testing import make_member, make_organization, rut_with_dv
from organizations.tests_isolation import build_portfolio
from people.models import Person
from properties.models import Property, Rental, RiskAssessment
from reconciliation.models import BankStatement

json_values = st.recursive(
    st.none() | st.booleans() | st.integers(min_value=-(2 ** 70), max_value=2 ** 70)
    | st.floats(allow_nan=False, allow_infinity=False) | st.text(max_size=40)
    | st.sampled_from(['', ' ', '0', '-1', '2026-02-30', '12.345.678-5', '\x00', '💥', 'a' * 300]),
    lambda children: st.lists(children, max_size=3) | st.dictionaries(st.text(max_size=8), children, max_size=3),
    max_leaves=5,
)

# Endpoint → campos que se llenan con valores generados (además de campos inventados).
WRITE_ENDPOINTS = {
    ('post', 'landlord-list'): ['rut', 'name', 'surname', 'email', 'phone', 'bank', 'bank_account_type', 'account_num'],
    ('post', 'property-list'): ['street_name', 'num1', 'town', 'landlord', 'property_type', 'size', 'price_clp',
                                'price_uf', 'is_uf', 'rol_sii', 'room_qty', 'agent'],
    ('post', 'rental-list'): ['property', 'tenant', 'price_clp', 'duration_months', 'start_date', 'is_prorated',
                              'prorated_amount', 'payment_method'],
    ('post', 'expense-list'): ['property', 'description', 'category', 'amount', 'date'],
    ('post', 'risk-assessment-list'): ['person', 'rental', 'inputs'],
    ('post', 'user-list'): ['email', 'first_name', 'last_name', 'rut', 'role', 'password'],
    ('patch', 'user-me'): ['first_name', 'email', 'timezone', 'role'],
    ('post', 'user-change-password'): ['current_password', 'new_password'],
}
SCORING_FIELDS = ['comuna', 'region', 'tipo_propiedad', 'monto_arriendo_clp', 'sueldo_liquido_clp', 'duracion_meses',
                  'edad_arrendatario', 'antiguedad_laboral_meses', 'morosidad_previa_dicom', 'atrasos_ultimos_6m',
                  'dias_atraso_promedio']


def bodies(fields):
    return st.fixed_dictionaries({}, optional={**{f: json_values for f in fields}, 'campo_inventado': json_values})


class ApiClientCase:
    @classmethod
    def setUpTestData(cls):
        cls.org = make_organization('Corredora robusta')
        cls.portfolio = build_portfolio(cls.org, 'r')
        cls.user = make_member(cls.org, 'titular', role='MASTER')

    def setUp(self):
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {AccessToken.for_user(self.user)}')
        uf = mock.patch('core.uf_utils.get_uf_value', return_value=40000.0)
        uf.start()
        self.addCleanup(uf.stop)


@tag('integration', 'RNF02')
class GeneratedBodiesTests(ApiClientCase, HypothesisTestCase):
    def assert_no_server_error(self, method, url, body):
        response = getattr(self.client, method)(url, body, format='json')
        self.assertLess(response.status_code, 500, f'{method.upper()} {url} {body!r}')

    @settings(max_examples=40)
    @given(st.data())
    def test_write_endpoints_never_answer_500(self, data):
        for (method, name), fields in WRITE_ENDPOINTS.items():
            self.assert_no_server_error(method, reverse(name), data.draw(bodies(fields), label=name))

    @settings(max_examples=40)
    @given(bodies(['payment_date', 'payment_method', 'amount', 'due_date']))
    def test_editing_an_installment_never_answers_500(self, body):
        self.assert_no_server_error('patch', reverse('payment-detail', args=[self.portfolio['payment'].public_id]), body)

    @settings(max_examples=40)
    @given(bodies(['active', 'price_clp', 'duration_months', 'start_date', 'tenant']))
    def test_editing_a_rental_never_answers_500(self, body):
        self.assert_no_server_error('patch', reverse('rental-detail', args=[self.portfolio['rental'].public_id]), body)

    @settings(max_examples=60)
    @given(bodies(SCORING_FIELDS))
    def test_risk_estimation_never_answers_500(self, body):
        self.assert_no_server_error('post', '/api/scoring/predict/', body)

    @settings(max_examples=30)
    @given(bodies(['display_name', 'phone', 'email', 'street', 'town', 'property_access', 'bank']))
    def test_editing_the_organization_never_answers_500(self, body):
        self.assert_no_server_error('patch', '/api/organization/', body)


@tag('integration', 'RNF02')
class MalformedRequestTests(ApiClientCase, TestCase):
    def test_broken_json_and_other_content_types(self):
        url = reverse('landlord-list')
        broken = self.client.generic('POST', url, '{"rut": "12.345.678-5",', content_type='application/json')
        self.assertEqual(broken.status_code, 400)
        self.assertIn('JSON', str(broken.data))
        text = self.client.generic('POST', url, 'rut=1', content_type='text/plain')
        self.assertEqual(text.status_code, 415)
        list_body = self.client.post(url, [1, 2, 3], format='json')
        self.assertEqual(list_body.status_code, 400)

    def test_errors_come_in_spanish(self):
        response = self.client.post(reverse('landlord-list'), {}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('Este campo es requerido.', str(response.data))


@tag('integration', 'RNF03')
class NoNPlusOneTests(TestCase):
    """Cada lista hace las mismas consultas con un registro que con cuatro (sección 5.1, punto 9)."""

    LISTS = ['person', 'landlord', 'tenant', 'property', 'propertyimage', 'rental', 'payment', 'expense',
             'risk-assessment', 'propertytype', 'user', 'notification', 'bank-statement', 'bank-movement', 'document']

    @classmethod
    def setUpTestData(cls):
        cls.small = make_organization('Corredora chica')
        cls.big = make_organization('Corredora grande')
        build_portfolio(cls.small, 's0')
        for i in range(4):
            build_portfolio(cls.big, f'g{i}', ruts=(rut_with_dv(20_000_000 + i), rut_with_dv(21_000_000 + i)),
                            rol_sii=f'01{i}-0{i}')
        cls.users = {}
        for org, n in ((cls.small, 1), (cls.big, 4)):
            master = make_member(org, f'titular_{n}', role='MASTER')
            brokers = [make_member(org, f'corredor_{n}_{i}', role='USER') for i in range(n)]
            for i in range(n):
                Notification.objects.create(user=master, title='Aviso', message=f'Aviso {i}')
            # Cada registro lo creó y editó un usuario distinto: una consulta por usuario también es N+1.
            for model in (Person, Property, Rental, RiskAssessment, BankStatement):
                for i, row in enumerate(model.objects.filter(organization=org).order_by('id')):
                    fields = {'created_by': brokers[i % n]}
                    if any(f.name == 'updated_by' for f in model._meta.get_fields()):
                        fields['updated_by'] = brokers[(i + 1) % n]
                    model.objects.filter(pk=row.pk).update(**fields)
            cls.users[n] = master

    def count(self, n, url):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f'Bearer {AccessToken.for_user(self.users[n])}')
        with mock.patch('core.uf_utils.get_uf_value', return_value=40000.0), \
                CaptureQueriesContext(connection) as queries:
            response = client.get(url)
        self.assertEqual(response.status_code, 200, url)
        return len(queries)

    def test_list_queries_do_not_grow_with_the_rows(self):
        for basename in self.LISTS:
            url = reverse(f'{basename}-list')
            with self.subTest(basename):
                self.assertEqual(self.count(4, url), self.count(1, url), f'{basename}: consultas por fila')
