"""
Activación y restablecimiento por enlace (plan de la consola, 4.8 y 6.1 "Activación"): token válido una
sola vez, vencido, de otro usuario, contraseña débil y cuentas del staff.
"""
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings, tag
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from organizations.testing import make_member, make_organization
from .activation import activation_link

User = get_user_model()
NEW_PASSWORD = 'Pradera!Norte58'


def parts(user):
    uid, token = activation_link(user).split('#', 1)[1].split('.', 1)
    return {'uid': uid, 'token': token}


@tag('RF01')
class ActivationTests(TestCase):
    def setUp(self):
        cache.clear()
        self.org = make_organization('Fuentes Propiedades')
        self.titular = make_member(self.org, 'titular', role='MASTER', first_name='Carla', last_name='Fuentes')
        self.new = make_member(self.org, 'nueva', role='USER', first_name='Rosa')
        self.new.set_unusable_password()
        self.new.save()
        self.client = APIClient()

    def test_the_link_greets_the_person_and_activates_the_account_once(self):
        link = parts(self.new)
        info = self.client.post(reverse('activate-check'), link, format='json').data
        self.assertEqual((info['mode'], info['email'], info['organization'], info['titular'], info['role']),
                         ('activate', self.new.email, 'Fuentes Propiedades', 'Carla Fuentes', 'USER'))
        self.assertIsNotNone(info['expires_at'])
        response = self.client.post(reverse('activate'), {**link, 'new_password': NEW_PASSWORD}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        login = self.client.post(reverse('token_obtain_pair'), {'email': self.new.email, 'password': NEW_PASSWORD},
                                 format='json')
        self.assertEqual(login.status_code, status.HTTP_200_OK)
        # Sirve una sola vez.
        again = self.client.post(reverse('activate'), {**link, 'new_password': 'Otra!Clave2026'}, format='json')
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(again.data['code'], 'link_invalid')

    def test_a_used_account_gets_a_reset_link(self):
        self.titular.last_login = timezone.now()
        self.titular.save()
        self.assertEqual(self.client.post(reverse('activate-check'), parts(self.titular), format='json').data['mode'],
                         'reset')

    @override_settings(PASSWORD_RESET_TIMEOUT=-1)
    def test_an_expired_link_does_not_work(self):
        response = self.client.post(reverse('activate-check'), parts(self.new), format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_a_token_of_another_user_or_altered_does_not_work(self):
        mine, theirs = parts(self.new), parts(self.titular)
        for data in ({'uid': mine['uid'], 'token': theirs['token']}, {'uid': mine['uid'], 'token': mine['token'] + 'x'},
                     {'uid': 'xx', 'token': mine['token']}):
            response = self.client.post(reverse('activate'), {**data, 'new_password': NEW_PASSWORD}, format='json')
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_a_weak_password_is_rejected_with_its_reason(self):
        response = self.client.post(reverse('activate'), {**parts(self.new), 'new_password': '12345678'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(response.data['new_password'])
        self.new.refresh_from_db()
        self.assertFalse(self.new.has_usable_password())

    def test_staff_accounts_are_not_activated_from_the_agency_app(self):
        staff = User.objects.create_user(username='owner@nua.cl', email='owner@nua.cl', password=NEW_PASSWORD,
                                         platform_role='OWNER')
        response = self.client.post(reverse('activate-check'), parts(staff), format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
