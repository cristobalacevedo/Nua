"""
Pruebas unitarias de las reglas de rango (accounts/permissions.py) y de las reglas de contraseña compartidas
con el frontend (testdata/claves.json). Sin base de datos: los usuarios son objetos simples.
anexos/plan-pruebas-automatizadas.md, sección 4.1.
"""
import json
from pathlib import Path
from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import (
    MinimumLengthValidator, NumericPasswordValidator, UserAttributeSimilarityValidator,
)
from django.core.exceptions import ValidationError
from django.test import SimpleTestCase, tag

from accounts.permissions import (
    can_assign_agents, can_assign_role, can_manage_target, can_manage_users, can_write_portfolio, is_admin_role,
    is_titular, role_rank,
)

TESTDATA = Path(__file__).resolve().parent.parent / 'testdata'
ROLES = ['MASTER', 'ADMIN', 'SUPERUSER', 'USER', 'GUEST']
RANK = {'GUEST': 0, 'USER': 1, 'SUPERUSER': 2, 'ADMIN': 3, 'MASTER': 4}


def user(role, *, org=1, superuser=False, natural=False, authenticated=True):
    organization = SimpleNamespace(is_natural=natural) if org else None
    return SimpleNamespace(role=role, is_superuser=superuser, is_authenticated=authenticated,
                           organization_id=org, organization=organization)


# Actores: los cinco roles y el superusuario de Django (sin rol de titular), en una corredora jurídica.
ACTORS = {role: user(role) for role in ROLES}
ACTORS['DJANGO_SUPERUSER'] = user('ADMIN', superuser=True)


def expected_manage(actor_key, target_role):
    """La regla escrita aparte, como tabla: quién administra la cuenta de quién en la misma corredora."""
    if actor_key not in ('MASTER', 'ADMIN', 'DJANGO_SUPERUSER') or target_role == 'MASTER':
        return False
    actor_rank = 4 if actor_key in ('MASTER', 'DJANGO_SUPERUSER') else RANK[actor_key]
    return actor_rank == 4 or RANK[target_role] < actor_rank


@tag('unit', 'RF01')
class RoleMatrixTests(SimpleTestCase):
    def test_who_manages_whose_account(self):
        for actor_key, actor in ACTORS.items():
            for target_role in ROLES:
                with self.subTest(actor=actor_key, target=target_role):
                    self.assertEqual(can_manage_target(actor, user(target_role)),
                                     expected_manage(actor_key, target_role))

    def test_who_assigns_which_role(self):
        for actor_key, actor in ACTORS.items():
            for role in ROLES:
                with self.subTest(actor=actor_key, role=role):
                    # Asignar un rol sigue la misma regla que administrar una cuenta de ese rol.
                    self.assertEqual(can_assign_role(actor, role), expected_manage(actor_key, role))

    def test_ranks_are_ordered_and_the_django_superuser_is_at_the_top(self):
        self.assertEqual([role_rank(ACTORS[r]) for r in ROLES], [4, 3, 2, 1, 0])
        self.assertEqual(role_rank(ACTORS['DJANGO_SUPERUSER']), 4)
        self.assertEqual(role_rank(SimpleNamespace(is_superuser=False, role='DESCONOCIDO')), 0)

    def test_nobody_manages_accounts_of_another_organization(self):
        for actor_key in ('MASTER', 'ADMIN', 'DJANGO_SUPERUSER'):
            for target_role in ROLES:
                with self.subTest(actor=actor_key, target=target_role):
                    self.assertFalse(can_manage_target(ACTORS[actor_key], user(target_role, org=2)))
        self.assertFalse(can_manage_target(user('MASTER', org=None), user('USER', org=None)))

    def test_capabilities_by_role(self):
        table = {
            # rol: (administra usuarios, asigna corredores, escribe la cartera, es administrador)
            'MASTER': (True, True, True, True),
            'ADMIN': (True, True, True, True),
            'SUPERUSER': (False, True, True, False),
            'USER': (False, False, True, False),
            'GUEST': (False, False, False, False),
            'DJANGO_SUPERUSER': (True, True, True, True),
        }
        for actor_key, expected in table.items():
            actor = ACTORS[actor_key]
            with self.subTest(actor=actor_key):
                self.assertEqual((can_manage_users(actor), can_assign_agents(actor), can_write_portfolio(actor),
                                  is_admin_role(actor)), expected)

    def test_a_natural_person_has_no_team_nor_agents_but_writes_her_portfolio(self):
        owner = user('MASTER', natural=True)
        self.assertFalse(can_manage_users(owner))
        self.assertFalse(can_assign_agents(owner))
        self.assertFalse(can_assign_role(owner, 'USER'))
        self.assertTrue(can_write_portfolio(owner))
        self.assertTrue(is_titular(owner))

    def test_anonymous_users_can_do_nothing(self):
        anonymous = user('MASTER', authenticated=False)
        for check in (can_manage_users, can_assign_agents, can_write_portfolio, is_admin_role, is_titular):
            with self.subTest(check=check.__name__):
                self.assertFalse(check(anonymous))
        self.assertFalse(is_admin_role(None))

    def test_the_titular_role_is_never_assigned_nor_its_account_managed(self):
        for actor_key in ACTORS:
            with self.subTest(actor=actor_key):
                self.assertFalse(can_assign_role(ACTORS[actor_key], 'MASTER'))
                self.assertFalse(can_manage_target(ACTORS[actor_key], user('MASTER')))

    def test_only_a_master_with_organization_is_titular(self):
        self.assertTrue(is_titular(ACTORS['MASTER']))
        self.assertFalse(is_titular(ACTORS['DJANGO_SUPERUSER']))
        self.assertFalse(is_titular(user('MASTER', org=None)))


@tag('unit', 'RF01')
class SharedPasswordRulesTests(SimpleTestCase):
    """Los mismos casos que src/utils/passwordRules.test.ts: lo que el frontend revisa en vivo coincide con Django."""

    data = json.loads((TESTDATA / 'claves.json').read_text(encoding='utf-8'))

    @staticmethod
    def passes(validator, password, owner=None):
        try:
            validator.validate(password, owner)
        except ValidationError:
            return False
        return True

    def test_cases(self):
        owner = get_user_model()(**self.data["owner"])  # sin guardar: el validador lee los campos del modelo
        for case in self.data['cases']:
            with self.subTest(case['case']):
                password = case['password']
                self.assertEqual(self.passes(MinimumLengthValidator(), password), case['length'])
                self.assertEqual(self.passes(NumericPasswordValidator(), password), case['numeric'])
                self.assertEqual(not self.passes(UserAttributeSimilarityValidator(), password, owner),
                                 case['similar'])
