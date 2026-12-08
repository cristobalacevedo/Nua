"""
Fase 4 del plan de la consola: identidad del staff, MFA, tokens propios, throttling y auditoría
(secciones 4.7 y 4.9, y 6.1 "Consola: autenticación" y "Auditoría").
"""
from io import StringIO
from unittest import mock

import pyotp
from django.core.cache import cache
from django.core.management import CommandError, call_command
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient
from rest_framework.throttling import SimpleRateThrottle
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import PlatformRole
from organizations.testing import make_member, make_organization
from . import audit, mfa
from .models import AuditEntry, StaffMFA
from .tokens import BackofficeRefreshToken, make_mfa_token

PASSWORD = 'Cl4ve!segura'


def make_staff(email='owner@nua.cl', role=PlatformRole.OWNER):
    from django.contrib.auth import get_user_model

    return get_user_model().objects.create_user(username=email, email=email, password=PASSWORD,
                                                platform_role=role, first_name='Ana')


def enroll(user):
    """Enrola y confirma el MFA de `user`; devuelve el secreto (para generar códigos en el test)."""
    secret = mfa.start_enrollment(user)['secret']
    StaffMFA.objects.filter(user=user).update(confirmed_at='2026-11-01T00:00:00Z')
    return secret


class ConsoleTestCase(TestCase):
    """Sin límite práctico de intentos (salvo en el test de throttling): cada test hace varios ingresos."""

    def setUp(self):
        cache.clear()
        patcher = mock.patch.dict(SimpleRateThrottle.THROTTLE_RATES, {'backoffice_auth': '1000/min'})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.client = APIClient()
        self.owner = make_staff()

    def login(self, email='owner@nua.cl', password=PASSWORD):
        return self.client.post(reverse('backoffice:login'), {'email': email, 'password': password}, format='json')

    def sign_in(self, user=None):
        """Ingreso completo (contraseña + TOTP) de un staff ya enrolado; devuelve los tokens."""
        user = user or self.owner
        secret = enroll(user) if not mfa.has_confirmed_mfa(user) else None
        step = self.login(user.email).data
        response = self.client.post(reverse('backoffice:mfa'),
                                    {'mfa_token': step['mfa_token'], 'code': pyotp.TOTP(secret).now()}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        return response.data


class LoginTests(ConsoleTestCase):
    def test_wrong_password_unknown_email_and_agency_accounts_get_the_same_answer(self):
        org = make_organization()
        make_member(org, 'titular', role='MASTER', password=PASSWORD)
        for email, password in (('owner@nua.cl', 'mala'), ('nadie@nua.cl', PASSWORD), ('titular@ejemplo.cl', PASSWORD)):
            response = self.login(email, password)
            self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
            self.assertEqual(response.data['detail'], "Correo o contraseña incorrectos.")
        failed = AuditEntry.objects.filter(action=audit.AUTH_LOGIN_FAILED)
        self.assertEqual(failed.count(), 3)
        self.assertEqual(failed.filter(actor=self.owner).count(), 1)  # el intento contra una cuenta del staff

    def test_without_mfa_the_next_step_is_enrollment(self):
        response = self.login()
        self.assertEqual(response.data['step'], 'enroll')
        self.assertNotIn('access', response.data)

    def test_enrollment_shows_the_secret_once_and_confirms_with_a_first_code(self):
        token = self.login().data['mfa_token']
        start = self.client.post(reverse('backoffice:mfa-enroll'), {'mfa_token': token}, format='json').data
        self.assertTrue(start['otpauth_uri'].startswith('otpauth://totp/'))
        self.assertIn('<svg', start['qr_svg'])
        # Va en un <img> (data:image/svg+xml): sin el espacio de nombres no se dibuja.
        self.assertIn('xmlns="http://www.w3.org/2000/svg"', start['qr_svg'])
        bad = self.client.post(reverse('backoffice:mfa-enroll'), {'mfa_token': token, 'code': '000000'}, format='json')
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)
        done = self.client.post(reverse('backoffice:mfa-enroll'),
                                {'mfa_token': token, 'code': pyotp.TOTP(start['secret']).now()}, format='json')
        self.assertEqual(done.status_code, status.HTTP_200_OK)
        self.assertEqual(len(done.data['recovery_codes']), 10)
        self.assertIn('access', done.data)
        # Ya enrolado, el próximo ingreso pide el código y no vuelve a mostrar el secreto.
        self.assertEqual(self.login().data['step'], 'mfa')
        again = self.client.post(reverse('backoffice:mfa-enroll'), {'mfa_token': token}, format='json')
        self.assertEqual(again.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertNotIn(start['secret'], StaffMFA.objects.get(user=self.owner).secret_encrypted)  # cifrado
        actions = set(AuditEntry.objects.values_list('action', flat=True))
        self.assertTrue({audit.AUTH_MFA_ENROLL, audit.AUTH_LOGIN, audit.AUTH_MFA_FAILED} <= actions)

    def test_a_totp_code_works_once(self):
        secret = enroll(self.owner)
        code = pyotp.TOTP(secret).now()
        first = self.client.post(reverse('backoffice:mfa'), {'mfa_token': self.login().data['mfa_token'], 'code': code},
                                 format='json')
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        replay = self.client.post(reverse('backoffice:mfa'), {'mfa_token': self.login().data['mfa_token'], 'code': code},
                                  format='json')
        self.assertEqual(replay.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(replay.data['code'], 'mfa_invalid')

    def test_recovery_codes_are_single_use(self):
        token = self.login().data['mfa_token']
        secret = self.client.post(reverse('backoffice:mfa-enroll'), {'mfa_token': token}, format='json').data['secret']
        codes = self.client.post(reverse('backoffice:mfa-enroll'), {'mfa_token': token, 'code': pyotp.TOTP(secret).now()},
                                 format='json').data['recovery_codes']
        response = self.client.post(reverse('backoffice:mfa'),
                                    {'mfa_token': self.login().data['mfa_token'], 'recovery_code': codes[0]}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['recovery_codes_left'], 9)
        again = self.client.post(reverse('backoffice:mfa'),
                                 {'mfa_token': self.login().data['mfa_token'], 'recovery_code': codes[0]}, format='json')
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)

    def test_an_expired_or_foreign_mfa_token_does_not_work(self):
        secret = enroll(self.owner)
        token = self.login().data['mfa_token']
        with mock.patch('backoffice.tokens.MFA_TOKEN_MAX_AGE', -1):
            response = self.client.post(reverse('backoffice:mfa'), {'mfa_token': token, 'code': pyotp.TOTP(secret).now()},
                                        format='json')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        # Un token de la etapa de enrolamiento no sirve para el paso del código, ni uno alterado.
        for value in (make_mfa_token(self.owner, 'enroll'), token[:-2] + 'xx'):
            response = self.client.post(reverse('backoffice:mfa'), {'mfa_token': value, 'code': '123456'}, format='json')
            self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_profile_and_permissions_by_role(self):
        tokens = self.sign_in()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        me = self.client.get(reverse('backoffice:me')).data
        self.assertEqual((me['platform_role'], me['mfa_enabled']), ('OWNER', True))
        self.assertEqual(me['permissions'], {'write': True, 'manage_plans': True, 'manage_staff': True, 'view_full_rut': True})
        viewer = make_staff('lectura@nua.cl', PlatformRole.VIEWER)
        self.client.credentials()
        tokens = self.sign_in(viewer)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        self.assertEqual(self.client.get(reverse('backoffice:me')).data['permissions'],
                         {'write': False, 'manage_plans': False, 'manage_staff': False, 'view_full_rut': False})


class ThrottlingTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_the_sixth_attempt_in_a_minute_is_rejected(self):
        client = APIClient()
        codes = [client.post(reverse('backoffice:login'), {'email': 'x@nua.cl', 'password': 'mala'}, format='json').status_code
                 for _ in range(6)]
        self.assertEqual(codes, [401] * 5 + [429])
        # El paso del código comparte el límite: también responde 429.
        response = client.post(reverse('backoffice:mfa'), {'mfa_token': 'x', 'code': '1'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_429_TOO_MANY_REQUESTS)


class TokenTests(ConsoleTestCase):
    def test_tokens_do_not_cross_between_the_console_and_the_agency_app(self):
        tokens = self.sign_in()
        # Token de la consola en la app de la corredora: 401.
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        self.assertEqual(self.client.get(reverse('user-me')).status_code, status.HTTP_401_UNAUTHORIZED)
        # Token de la app de la corredora en la consola: 401.
        org = make_organization()
        titular = make_member(org, 'titular', role='MASTER')
        agency = RefreshToken.for_user(titular)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {agency.access_token}")
        self.assertEqual(self.client.get(reverse('backoffice:me')).status_code, status.HTTP_401_UNAUTHORIZED)
        # El refresh de la corredora tampoco rota en la consola.
        self.client.credentials()
        response = self.client.post(reverse('backoffice:refresh'), {'refresh': str(agency)}, format='json')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        # Y el staff no ingresa por el login de la app.
        response = self.client.post(reverse('token_obtain_pair'), {'email': 'owner@nua.cl', 'password': PASSWORD},
                                    format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.data['code'], 'staff_account')

    def test_an_agency_user_with_a_console_shaped_token_is_rejected(self):
        org = make_organization()
        titular = make_member(org, 'titular', role='MASTER')
        forged = BackofficeRefreshToken.for_user(titular).access_token
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {forged}")
        self.assertEqual(self.client.get(reverse('backoffice:me')).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_refresh_rotates_keeps_the_eight_hour_cap_and_logout_blacklists(self):
        tokens = self.sign_in()
        original = BackofficeRefreshToken(tokens['refresh'])
        rotated = self.client.post(reverse('backoffice:refresh'), {'refresh': tokens['refresh']}, format='json')
        self.assertEqual(rotated.status_code, status.HTTP_200_OK)
        self.assertEqual(BackofficeRefreshToken(rotated.data['refresh'])['exp'], original['exp'])
        # El refresh anterior quedó en la lista negra.
        reused = self.client.post(reverse('backoffice:refresh'), {'refresh': tokens['refresh']}, format='json')
        self.assertEqual(reused.status_code, status.HTTP_401_UNAUTHORIZED)
        # Cerrar sesión deja el actual en la lista negra.
        self.client.post(reverse('backoffice:logout'), {'refresh': rotated.data['refresh']}, format='json')
        after = self.client.post(reverse('backoffice:refresh'), {'refresh': rotated.data['refresh']}, format='json')
        self.assertEqual(after.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertTrue(AuditEntry.objects.filter(action=audit.AUTH_LOGOUT, actor=self.owner).exists())

    def test_access_lasts_fifteen_minutes(self):
        tokens = self.sign_in()
        from .tokens import BackofficeAccessToken

        access = BackofficeAccessToken(tokens['access'])
        self.assertEqual(access['exp'] - access['iat'], 15 * 60)


class AuditTests(ConsoleTestCase):
    def test_entries_are_append_only(self):
        entry = audit.record(audit.STAFF_CREATE, target=self.owner)
        entry.reason = "otro"
        with self.assertRaises(PermissionError):
            entry.save()
        with self.assertRaises(PermissionError):
            entry.delete()
        with self.assertRaises(PermissionError):
            AuditEntry.objects.all().update(reason='x')
        with self.assertRaises(PermissionError):
            AuditEntry.objects.all().delete()

    def test_sensitive_actions_require_reason_and_identity_verification(self):
        with self.assertRaises(audit.MissingJustification):
            audit.record(audit.SUBSCRIPTION_SUSPEND, actor=self.owner, reason=' ')
        with self.assertRaises(audit.MissingJustification):
            audit.record(audit.USER_RESET_LINK, actor=self.owner, reason='Olvidó su clave')
        entry = audit.record(audit.USER_RESET_LINK, actor=self.owner, reason='Olvidó su clave',
                             verification='Correo registrado y RUT')
        self.assertEqual((entry.actor_role, entry.verification), ('OWNER', 'Correo registrado y RUT'))
        self.assertEqual(AuditEntry.objects.count(), 1)


class CommandTests(ConsoleTestCase):
    def test_create_staff_validates_and_audits(self):
        out = StringIO()
        call_command('create_staff', '--email', 'operadora@nua.cl', '--role', 'OPERATOR', '--first-name', 'Rosa',
                     '--password', 'Pradera!Norte58', stdout=out)
        self.assertIn('Operador', out.getvalue())
        entry = AuditEntry.objects.get(action=audit.STAFF_CREATE)
        self.assertEqual((entry.actor, entry.changes['platform_role']), (None, 'OPERATOR'))
        with self.assertRaises(CommandError):
            call_command('create_staff', '--email', 'OPERADORA@nua.cl', '--role', 'VIEWER', '--password', 'Pradera!Norte58')
        with self.assertRaises(CommandError):
            call_command('create_staff', '--email', 'otra@nua.cl', '--role', 'VIEWER', '--password', '12345678')

    def test_reset_staff_mfa_requires_a_reason_and_forces_a_new_enrollment(self):
        enroll(self.owner)
        with self.assertRaises(CommandError):
            call_command('reset_staff_mfa', '--email', 'owner@nua.cl', '--reason', ' ')
        call_command('reset_staff_mfa', '--email', 'owner@nua.cl', '--reason', 'Perdió el teléfono', stdout=StringIO())
        self.assertFalse(mfa.has_confirmed_mfa(self.owner))
        self.assertEqual(self.login().data['step'], 'enroll')
        self.assertEqual(AuditEntry.objects.get(action=audit.STAFF_RESET_MFA).reason, 'Perdió el teléfono')

    def test_activation_link_requires_identity_verification(self):
        org = make_organization()
        titular = make_member(org, 'titular', role='MASTER')
        with self.assertRaises(CommandError):
            call_command('activation_link', '--email', titular.email, '--reason', 'Olvidó su clave', '--verification', '')
        out = StringIO()
        call_command('activation_link', '--email', titular.email, '--reason', 'Olvidó su clave',
                     '--verification', 'Pidió desde su correo; confirmó RUT', stdout=out)
        self.assertIn('/activar#', out.getvalue())
        entry = AuditEntry.objects.get(action=audit.USER_RESET_LINK)
        self.assertEqual((entry.organization, entry.changes['sent_to']), (org, titular.email))
        # Al staff no se le emite un enlace de la app de la corredora.
        with self.assertRaises(CommandError):
            call_command('activation_link', '--email', 'owner@nua.cl', '--reason', 'x', '--verification', 'x')


class CorsTests(TestCase):
    @override_settings(CORS_ALLOWED_ORIGINS=['http://localhost:5173'], CORS_ALLOW_ALL_ORIGINS=False)
    def test_only_the_configured_origins_are_allowed(self):
        client = APIClient()
        allowed = client.options(reverse('token_obtain_pair'), HTTP_ORIGIN='http://localhost:5173',
                                 HTTP_ACCESS_CONTROL_REQUEST_METHOD='POST')
        self.assertEqual(allowed.headers.get('Access-Control-Allow-Origin'), 'http://localhost:5173')
        other = client.options(reverse('token_obtain_pair'), HTTP_ORIGIN='https://otro.ejemplo.cl',
                               HTTP_ACCESS_CONTROL_REQUEST_METHOD='POST')
        self.assertIsNone(other.headers.get('Access-Control-Allow-Origin'))


class AccountTests(ConsoleTestCase):
    def test_change_password_and_regenerate_recovery_codes(self):
        import time

        secret = enroll(self.owner)
        # Un instante fijo: si se calculara now() de nuevo más abajo y en medio se cruzara el límite de 30 s
        # (cambiar la clave con PBKDF2 toma su tiempo), el código "reutilizado" sería el del paso siguiente,
        # que es válido, y la prueba fallaba al azar en el CI.
        started = time.time()
        login_code = pyotp.TOTP(secret).at(started)
        step = self.login().data
        tokens = self.client.post(reverse('backoffice:mfa'), {'mfa_token': step['mfa_token'],
                                                              'code': login_code}, format='json').data
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        bad = self.client.post(reverse('backoffice:me-change-password'),
                               {'current_password': 'mala', 'new_password': 'Pradera!Norte58'}, format='json')
        self.assertIn('current_password', bad.data)
        ok = self.client.post(reverse('backoffice:me-change-password'),
                              {'current_password': PASSWORD, 'new_password': 'Pradera!Norte58'}, format='json')
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        self.owner.refresh_from_db()
        self.assertTrue(self.owner.check_password('Pradera!Norte58'))
        # Códigos nuevos con el código del paso siguiente (el actual ya se usó para entrar).
        reused = self.client.post(reverse('backoffice:me-recovery-codes'), {'code': login_code}, format='json')
        self.assertEqual(reused.status_code, status.HTTP_400_BAD_REQUEST)
        fresh = self.client.post(reverse('backoffice:me-recovery-codes'),
                                 {'code': pyotp.TOTP(secret).at(started + 30)}, format='json')
        self.assertEqual(len(fresh.data['recovery_codes']), 10)
        self.assertEqual(self.client.get(reverse('backoffice:me')).data['recovery_codes_left'], 10)
        self.assertTrue(AuditEntry.objects.filter(action='staff.change_password').exists())
