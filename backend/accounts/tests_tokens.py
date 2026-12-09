"""
Autenticación de la API de la app con tokens malos (anexos/plan-pruebas-automatizadas.md, sección 5.1,
punto 8): vencido, firma alterada, sin algoritmo, de la consola, de una cuenta desactivada, con el id entero
de antes, el refresh usado como access y el de una cuenta del staff. Ninguno entra; ninguno da 500.
"""
import base64
import json
import unittest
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
    DEF-20: el access token de la app dura 7 días. Uno robado sirve una semana y no hay cómo revocarlo
    (solo el refresh va a la lista negra). Debe durar 30 minutos o menos y renovarse con el refresh.
    """

    def login_token(self):
        make_member(make_organization('Corredora tokens'), 'duracion', password='Cl4ve!segura')
        response = self.client.post('/api/auth/login/', {'email': 'duracion@ejemplo.cl', 'password': 'Cl4ve!segura'},
                                    content_type='application/json')
        self.assertEqual(response.status_code, 200)
        return AccessToken(response.json()['access'])

    @unittest.expectedFailure  # DEF-20: hoy dura 7 días
    def test_the_access_token_lasts_thirty_minutes_at_most(self):
        token = self.login_token()
        self.assertLessEqual(token['exp'] - token['iat'], 30 * 60)

    def test_the_refresh_token_outlives_the_access_token(self):
        token = self.login_token()
        refresh = RefreshToken.for_user(get_user_model().objects.get(email='duracion@ejemplo.cl'))
        self.assertGreater(refresh['exp'] - refresh['iat'], token['exp'] - token['iat'])
