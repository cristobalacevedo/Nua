"""
Autenticación de la API de la app con tokens malos (anexos/plan-pruebas-automatizadas.md, sección 5.1,
punto 8): vencido, firma alterada, sin algoritmo, de la consola, de una cuenta desactivada, con el id entero
de antes, el refresh usado como access y el de una cuenta del staff. Ninguno entra; ninguno da 500.
"""
import base64
import json
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase, tag
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from accounts.models import PlatformRole
from backoffice.tokens import issue_tokens
from organizations.testing import make_member, make_organization

URL = '/api/properties/'


def b64(data: dict) -> str:
    return base64.urlsafe_b64encode(json.dumps(data).encode()).rstrip(b'=').decode()


@tag('integration', 'RF01', 'RNF02')
class BadTokenTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = make_organization('Corredora tokens')
        cls.user = make_member(cls.org, 'titular', role='MASTER')

    def get(self, token, url=URL):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
        return client.get(url)

    def test_a_good_token_works(self):
        self.assertEqual(self.get(AccessToken.for_user(self.user)).status_code, 200)

    def test_an_expired_token(self):
        token = AccessToken.for_user(self.user)
        token.set_exp(lifetime=-timedelta(seconds=1))
        self.assertEqual(self.get(token).status_code, 401)

    def test_a_tampered_signature_or_payload(self):
        header, payload, signature = str(AccessToken.for_user(self.user)).split('.')
        other = make_member(self.org, 'otro', role='GUEST')
        forged_payload = b64({**json.loads(base64.urlsafe_b64decode(payload + '==')),
                              'user_id': str(other.public_id)})
        for token in (f'{header}.{payload}.{signature[:-4]}AAAA', f'{header}.{forged_payload}.{signature}'):
            with self.subTest(token=token[-12:]):
                self.assertEqual(self.get(token).status_code, 401)

    def test_a_token_without_algorithm(self):
        claims = json.loads(base64.urlsafe_b64decode(str(AccessToken.for_user(self.user)).split('.')[1] + '=='))
        self.assertEqual(self.get(f"{b64({'alg': 'none', 'typ': 'JWT'})}.{b64(claims)}.").status_code, 401)

    def test_the_refresh_token_is_not_an_access_token(self):
        self.assertEqual(self.get(RefreshToken.for_user(self.user)).status_code, 401)

    def test_a_console_token_does_not_open_the_app_nor_the_other_way_around(self):
        staff = get_user_model().objects.create_user(username='owner@nua.cl', email='owner@nua.cl',
                                                     password='Cl4ve!segura', platform_role=PlatformRole.OWNER)
        self.assertEqual(self.get(issue_tokens(staff)['access']).status_code, 401)
        self.assertEqual(self.get(AccessToken.for_user(self.user), '/api/backoffice/me/').status_code, 401)

    def test_a_staff_account_with_an_app_token_has_no_organization(self):
        staff = get_user_model().objects.create_user(username='op@nua.cl', email='op@nua.cl', password='Cl4ve!segura',
                                                     platform_role=PlatformRole.OPERATOR)
        self.assertEqual(self.get(AccessToken.for_user(staff)).status_code, 403)

    def test_a_deactivated_account(self):
        token = AccessToken.for_user(self.user)
        type(self.user).objects.filter(pk=self.user.pk).update(is_active=False)
        self.assertEqual(self.get(token).status_code, 401)

    def test_a_token_with_the_old_integer_id(self):
        token = AccessToken.for_user(self.user)
        token['user_id'] = self.user.pk  # antes de los identificadores públicos (core/public_ids.py)
        self.assertEqual(self.get(token).status_code, 401)

    def test_garbage_in_the_header(self):
        for value in ('Bearer', 'Bearer ', 'Bearer a.b', 'Bearer ' + 'x' * 5000, 'Basic dXNlcjpwYXNz', 'Token abc'):
            with self.subTest(value=value[:20]):
                client = APIClient()
                client.credentials(HTTP_AUTHORIZATION=value)
                self.assertIn(client.get(URL).status_code, (401, 403))


@tag('regression', 'DEF-20', 'RF01', 'RNF02')
class AccessTokenLifetimeTests(TestCase):
    """
    DEF-20: el access token de la app duraba 7 días. Uno robado servía una semana y no había cómo revocarlo.
    Dura 30 minutos o menos y se renueva con el refresh, que sirve una vez.
    """

    def login_token(self):
        make_member(make_organization('Corredora tokens'), 'duracion', password='Cl4ve!segura')
        response = self.client.post('/api/auth/login/', {'email': 'duracion@ejemplo.cl', 'password': 'Cl4ve!segura'},
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        return AccessToken(response.json()['access'])

    def test_the_access_token_lasts_thirty_minutes_at_most(self):
        token = self.login_token()
        self.assertLessEqual(token['exp'] - token['iat'], 30 * 60)

    def test_the_refresh_token_outlives_the_access_token(self):
        token = self.login_token()
        refresh = RefreshToken.for_user(get_user_model().objects.get(email='duracion@ejemplo.cl'))
        self.assertGreater(refresh['exp'] - refresh['iat'], token['exp'] - token['iat'])


@tag('integration', 'regression', 'DEF-20', 'RF01', 'RNF02')
class SessionRenewalTests(TestCase):
    """La sesión de la app: renovarla cambia el refresh, y salir o cambiar la contraseña la terminan."""

    PASSWORD = 'Cl4ve!segura'

    def setUp(self):
        self.user = make_member(make_organization('Corredora sesión'), 'sesion', role='MASTER', password=self.PASSWORD)

    def post(self, path, data, access=None):
        client = APIClient()
        if access:
            client.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')
        return client.post(f'/api/{path}', data, format='json')

    def sign_in(self):
        return self.post('auth/login/', {'email': self.user.email, 'password': self.PASSWORD}).data

    def renew(self, refresh):
        return self.post('auth/refresh/', {'refresh': refresh})

    def test_renewing_changes_the_refresh_and_the_old_one_stops_working(self):
        first = self.sign_in()
        renewed = self.renew(first['refresh'])
        self.assertEqual(renewed.status_code, 200)
        self.assertNotEqual(renewed.data['refresh'], first['refresh'])
        self.assertEqual(self.post('users/change-password/', {}, renewed.data['access']).status_code, 400)
        self.assertEqual(self.renew(first['refresh']).status_code, 401)
        self.assertEqual(self.renew(renewed.data['refresh']).status_code, 200)

    def test_signing_out_ends_the_session(self):
        session = self.sign_in()
        self.assertEqual(self.post('auth/logout/', {'refresh': session['refresh']}).status_code, 200)
        self.assertEqual(self.renew(session['refresh']).status_code, 401)

    def test_changing_the_password_closes_the_other_sessions(self):
        here, elsewhere = self.sign_in(), self.sign_in()
        changed = self.post('users/change-password/',
                            {'current_password': self.PASSWORD, 'new_password': 'Otra-clave-2026'}, here['access'])
        self.assertEqual(changed.status_code, 200, changed.data)
        self.assertEqual(self.renew(elsewhere['refresh']).status_code, 401)
        self.assertEqual(self.renew(here['refresh']).status_code, 401)
        self.assertEqual(self.renew(changed.data['refresh']).status_code, 200)

    def test_a_removed_deactivated_or_unknown_account_cannot_renew(self):
        session = self.sign_in()
        type(self.user).objects.filter(pk=self.user.pk).update(is_active=False)
        self.assertEqual(self.renew(session['refresh']).status_code, 401)
        for user_id in ('00000000-0000-4000-8000-000000000000', 7):
            token = RefreshToken.for_user(self.user)
            token['user_id'] = user_id
            with self.subTest(user_id=user_id):
                self.assertEqual(self.renew(str(token)).status_code, 401)

    def test_neither_an_access_nor_a_console_token_renews(self):
        self.assertEqual(self.renew(self.sign_in()['access']).status_code, 401)
        staff = get_user_model().objects.create_user(username='s@nua.cl', email='s@nua.cl', password=self.PASSWORD,
                                                     platform_role=PlatformRole.OWNER)
        self.assertEqual(self.renew(issue_tokens(staff)['refresh']).status_code, 401)
