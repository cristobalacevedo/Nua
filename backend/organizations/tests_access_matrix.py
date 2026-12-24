"""
Matriz de acceso completa (anexos/plan-pruebas-automatizadas.md, sección 5.1, punto 1).

Tres cortes, cada uno contra una tabla del resultado esperado escrita aparte del código:
1. Actor (los cinco roles, el Corredor en modo "solo las propias" y el superusuario de Django) × endpoint ×
   método, sin suscripción (acceso completo).
2. Estado de la suscripción × endpoint × método, con el titular.
3. Plan sin la estimación de riesgo × los endpoints de riesgo.

Se prueba el permiso, no la validación: "permitido" es que la API no responda 401, 403 ni 404 (un cuerpo
vacío puede dar 400) y nunca 500; "negado", 403; "oculto", 404 (un registro que el Corredor no tiene a su
cargo). Cada petición corre en un savepoint que se revierte, así ninguna cambia lo que ve la siguiente. Un
endpoint nuevo sin fila en ENDPOINTS hace fallar el guardia.
"""
from datetime import timedelta
from unittest import mock

from django.db import transaction
from django.test import TestCase, tag
from django.urls import reverse
from django.utils import timezone
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework.test import APIClient

from nua_backend.urls import router
from organizations.models import PropertyAccess, Subscription
from organizations.testing import make_member, make_organization, make_plan, subscribe
from organizations.tests_isolation import build_portfolio

ACTORS = ['titular', 'administrador', 'supervisor', 'corredor', 'corredor_asignado', 'invitado', 'superusuario']

# Quién puede, por regla. Las reglas vienen de accounts/permissions.py, organizations/scoping.py y CLAUDE.md.
RULES = {
    'leer': set(ACTORS),                                     # cualquier miembro lee
    'propio': set(ACTORS),                                   # la cuenta propia (Mi cuenta, cambiar la clave)
    'calcular': set(ACTORS),                                 # calcular el riesgo no escribe la cartera
    'escribir': set(ACTORS) - {'invitado'},                  # el Invitado solo lee la cartera
    'administrar': {'titular', 'administrador', 'superusuario'},  # catálogos propios, corredora, equipo
    'asignar': {'titular', 'administrador', 'supervisor', 'superusuario'},  # corredor a cargo
    'titular': {'titular'},                                  # transferir la titularidad
    # Conciliación por cartola (RF07): es de toda la cartera, así que no la usa el Corredor de "solo las propias".
    'conciliar-leer': set(ACTORS) - {'corredor_asignado'},
    'conciliar': set(ACTORS) - {'invitado', 'corredor_asignado'},
    'nadie': set(),                                          # catálogos de Nua: solo el admin de Django
}

# Modelos que el Corredor en modo "solo las propias" ve solo si cuelgan de una propiedad suya.
AGENT_SCOPED = ['person', 'landlord', 'tenant', 'property', 'propertyimage', 'rental', 'payment', 'expense',
                'risk-assessment']
UPDATABLE = [b for b in AGENT_SCOPED if b != 'risk-assessment']
CATALOGS = ['country', 'region', 'town', 'bank', 'bankaccounttype']


def endpoints():
    """(nombre, método, ruta o (basename, acción, clave del objeto), regla). La regla dice quién puede."""
    rows = []
    for basename in AGENT_SCOPED:
        rows += [
            (f'{basename} listar', 'get', (basename, 'list', None), 'leer'),
            (f'{basename} crear', 'post', (basename, 'list', None), 'escribir'),
            (f'{basename} ver', 'get', (basename, 'detail', basename), 'leer'),
            (f'{basename} eliminar', 'delete', (basename, 'detail', basename), 'escribir'),
        ]
    rows += [(f'{b} editar', 'patch', (b, 'detail', b), 'escribir') for b in UPDATABLE]
    rows += [
        ('propertytype listar', 'get', ('propertytype', 'list', None), 'leer'),
        ('propertytype crear', 'post', ('propertytype', 'list', None), 'administrar'),
        ('propertytype ver', 'get', ('propertytype', 'detail', 'propertytype'), 'leer'),
        ('propertytype editar', 'patch', ('propertytype', 'detail', 'propertytype'), 'administrar'),
        ('propertytype eliminar', 'delete', ('propertytype', 'detail', 'propertytype'), 'administrar'),
        ('property resumen', 'get', ('property', 'summary', None), 'leer'),
        ('property filtros', 'get', ('property', 'filters', None), 'leer'),
        ('property archivar', 'post', ('property', 'archive', 'property'), 'escribir'),
        ('property desarchivar', 'post', ('property', 'unarchive', 'property'), 'escribir'),
        ('property reasignar', 'post', ('property', 'assign-agent', None), 'asignar'),
        ('person resumen', 'get', ('person', 'summary', None), 'leer'),
        ('rental resumen', 'get', ('rental', 'summary', None), 'leer'),
        ('resumen del mes', 'get', ('dashboard-stats', 'list', None), 'leer'),
        ('avisos', 'get', ('notification', 'list', None), 'leer'),
        ('equipo listar', 'get', ('user', 'list', None), 'leer'),
        ('equipo crear', 'post', ('user', 'list', None), 'administrar'),
        ('equipo corredores', 'get', ('user', 'agents', None), 'leer'),
        ('mi cuenta ver', 'get', ('user', 'me', None), 'leer'),
        ('mi cuenta editar', 'patch', ('user', 'me', None), 'propio'),
        ('cambiar la clave', 'post', ('user', 'change-password', None), 'propio'),
        ('corredora ver', 'get', '/api/organization/', 'leer'),
        ('corredora editar', 'patch', '/api/organization/', 'administrar'),
        ('transferir la titularidad', 'post', '/api/organization/transfer-ownership/', 'titular'),
        ('UF', 'get', '/api/uf/', 'leer'),
        ('riesgo opciones', 'get', '/api/scoring/options/', 'calcular'),
        ('riesgo calcular', 'post', '/api/scoring/predict/', 'calcular'),
        ('cartola listar', 'get', ('bank-statement', 'list', None), 'conciliar-leer'),
        ('cartola subir', 'post', ('bank-statement', 'list', None), 'conciliar'),
        ('cartola ver', 'get', ('bank-statement', 'detail', 'bank-statement'), 'conciliar-leer'),
        ('cartola eliminar', 'delete', ('bank-statement', 'detail', 'bank-statement'), 'conciliar'),
        ('cartola confirmar exactas', 'post', ('bank-statement', 'confirm-exact', 'bank-statement'), 'conciliar'),
        ('abono listar', 'get', ('bank-movement', 'list', None), 'conciliar-leer'),
        ('abono ver', 'get', ('bank-movement', 'detail', 'bank-movement'), 'conciliar-leer'),
        ('abono confirmar', 'post', ('bank-movement', 'confirm', 'bank-movement'), 'conciliar'),
        ('abono descartar', 'post', ('bank-movement', 'discard', 'bank-movement'), 'conciliar'),
        ('abono restaurar', 'post', ('bank-movement', 'restore', 'bank-movement'), 'conciliar'),
        ('contrato historia', 'get', ('rental', 'history', 'rental'), 'leer'),
        ('pago comprobante', 'get', ('payment', 'receipt', 'payment'), 'leer'),
        ('documento listar', 'get', ('document', 'list', None), 'conciliar-leer'),
        ('liquidación emitir', 'post', ('document', 'list', None), 'conciliar'),
        ('liquidación previa', 'get', ('document', 'preview', None), 'conciliar-leer'),
        ('documento ver', 'get', ('document', 'detail', 'document'), 'conciliar-leer'),
        ('documento PDF', 'get', ('document', 'pdf', 'document'), 'conciliar-leer'),
        ('liquidación anular', 'post', ('document', 'void', 'document'), 'conciliar'),
        ('abono deshacer', 'post', ('bank-movement', 'undo', 'bank-movement'), 'conciliar'),
    ]
    for basename in CATALOGS:
        rows += [(f'{basename} listar', 'get', (basename, 'list', None), 'leer'),
                 (f'{basename} crear', 'post', (basename, 'list', None), 'nadie')]
    return rows


class AccessMatrixCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = make_organization('Corredora todo el equipo')
        cls.portfolio = build_portfolio(cls.org, 'm')
        cls.users = {
            'titular': make_member(cls.org, 'titular', role='MASTER'),
            'administrador': make_member(cls.org, 'administrador', role='ADMIN'),
            'supervisor': make_member(cls.org, 'supervisor', role='SUPERUSER'),
            'corredor': make_member(cls.org, 'corredor', role='USER'),
            'invitado': make_member(cls.org, 'invitado', role='GUEST'),
            'superusuario': make_member(cls.org, 'superusuario', role='ADMIN', is_superuser=True, is_staff=True),
        }
        # El Corredor de "solo las propias", en otra corredora: una cartera a su cargo y otra que no.
        cls.org_assigned = make_organization('Corredora solo las propias', property_access=PropertyAccess.ASSIGNED)
        cls.users['corredor_asignado'] = make_member(cls.org_assigned, 'asignado', role='USER')
        make_member(cls.org_assigned, 'titular_asignado', role='MASTER')
        cls.own = build_portfolio(cls.org_assigned, 'propia', agent=cls.users['corredor_asignado'])
        cls.foreign = build_portfolio(cls.org_assigned, 'ajena', ruts=('13.000.000-3', '14.000.000-8'),
                                      rol_sii='0002-002')
        cls.tokens = {name: str(RefreshToken.for_user(user).access_token) for name, user in cls.users.items()}

    def setUp(self):
        uf = mock.patch('core.uf_utils.get_uf_value', return_value=40000.0)
        uf.start()
        self.addCleanup(uf.stop)

    def portfolio_for(self, actor, foreign=False):
        if actor == 'corredor_asignado':
            return self.foreign if foreign else self.own
        return self.portfolio

    def url(self, target, portfolio):
        if isinstance(target, str):
            return target
        basename, action, key = target
        if key is None:
            return reverse(f'{basename}-{action}')
        return reverse(f'{basename}-{action}', args=[portfolio[key].public_id])

    def call(self, actor, method, url):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.tokens[actor]}')
        with transaction.atomic():
            response = getattr(client, method)(url, {}, format='json')
            transaction.set_rollback(True)
        return response

    def check(self, response, expected, label):
        status = response.status_code
        self.assertLess(status, 500, f'{label}: {status}')
        if expected == 'permitido':
            self.assertNotIn(status, (401, 403, 404), f'{label}: {status} {getattr(response, "data", "")}')
        elif expected == 'negado':
            self.assertEqual(status, 403, f'{label}: {status} {getattr(response, "data", "")}')
        else:
            self.assertEqual(status, 404, f'{label}: {status}')
        return status


@tag('integration', 'RF01', 'RF02')
class RoleAccessMatrixTests(AccessMatrixCase):
    def test_every_actor_on_every_endpoint(self):
        checked = 0
        for name, method, target, rule in endpoints():
            for actor in ACTORS:
                expected = 'permitido' if actor in RULES[rule] else 'negado'
                label = f'{actor} → {name} ({method.upper()})'
                with self.subTest(label):
                    self.check(self.call(actor, method, self.url(target, self.portfolio_for(actor))), expected, label)
                    checked += 1
        self.assertGreater(checked, 400)

    def test_a_broker_in_assigned_mode_does_not_find_what_is_not_his(self):
        """Lo que no está a su cargo da 404 (no 403): ni siquiera sabe que existe."""
        for name, method, target, rule in endpoints():
            if isinstance(target, str) or target[2] not in AGENT_SCOPED:
                continue
            label = f'corredor_asignado → {name} ajeno ({method.upper()})'
            with self.subTest(label):
                expected = 'oculto' if 'corredor_asignado' in RULES[rule] else 'negado'
                self.check(self.call('corredor_asignado', method, self.url(target, self.foreign)), expected, label)

    def test_the_matrix_covers_every_registered_viewset(self):
        """Guardia: un ViewSet nuevo necesita sus filas en endpoints() (o una razón para quedar fuera)."""
        covered = {t[0] for _, _, t, _ in endpoints() if not isinstance(t, str)}
        registered = {basename for _, _, basename in router.registry}
        self.assertEqual(registered - covered, set(), 'Agrega sus filas a endpoints().')


# Estado → acceso de la corredora (organizations/subscriptions.py y SubscriptionAccessPolicy).
STATES = ['sin suscripción', 'trial', 'active', 'past_due', 'suspended', 'trial_expired', 'cancelled']


@tag('integration', 'RF01')
class SubscriptionAccessMatrixTests(AccessMatrixCase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.plan = make_plan(kind=cls.org.kind, includes_risk=True)

    def set_state(self, state):
        Subscription.objects.filter(organization=self.org).delete()
        if state == 'sin suscripción':
            return
        if state == 'trial_expired':
            subscribe(self.org, self.plan, status='trial', trial_ends_at=timezone.localdate() - timedelta(days=1))
        else:
            subscribe(self.org, self.plan, status=state)

    @staticmethod
    def expected(state, method, rule):
        """Con el titular: lo que permite cada estado."""
        allowed_by_role = 'titular' in RULES[rule]
        if state == 'cancelled':
            return 'negado', 'organization_cancelled'
        if state in ('suspended', 'trial_expired') and method != 'get' and rule not in ('propio', 'calcular'):
            return 'negado', None  # solo lectura (o, en los catálogos de Nua, nadie escribe)
        return ('permitido', None) if allowed_by_role else ('negado', None)

    def test_every_state_on_every_endpoint(self):
        for state in STATES:
            self.set_state(state)
            for name, method, target, rule in endpoints():
                expected, code = self.expected(state, method, rule)
                label = f'{state} → {name} ({method.upper()})'
                with self.subTest(label):
                    response = self.call('titular', method, self.url(target, self.portfolio))
                    self.check(response, expected, label)
                    if code:
                        self.assertEqual(response.data.get('code'), code, label)
                    if expected == 'negado' and state in ('suspended', 'trial_expired') and rule != 'nadie':
                        self.assertEqual(response.data.get('code'), 'organization_suspended', label)


@tag('integration', 'RF09')
class RiskFeatureMatrixTests(AccessMatrixCase):
    def test_a_plan_without_risk_blocks_estimating_and_saving_but_not_reading_or_deleting(self):
        subscribe(self.org, make_plan(kind=self.org.kind, includes_risk=False), status='active')
        cases = [
            ('riesgo opciones', 'get', '/api/scoring/options/', 'negado'),
            ('riesgo calcular', 'post', '/api/scoring/predict/', 'negado'),
            ('evaluación crear', 'post', ('risk-assessment', 'list', None), 'negado'),
            ('evaluación listar', 'get', ('risk-assessment', 'list', None), 'permitido'),
            ('evaluación ver', 'get', ('risk-assessment', 'detail', 'risk-assessment'), 'permitido'),
            ('evaluación eliminar', 'delete', ('risk-assessment', 'detail', 'risk-assessment'), 'permitido'),
        ]
        for name, method, target, expected in cases:
            with self.subTest(name):
                response = self.call('titular', method, self.url(target, self.portfolio))
                self.check(response, expected, name)
                if expected == 'negado':
                    self.assertEqual(response.data.get('code'), 'plan_feature', name)
