"""
Cifrado en reposo de los datos bancarios, de contacto y crediticios (RNF01): AES-256-GCM por campo. Las pruebas
leen las columnas con SQL, porque el ORM ya entrega el valor descifrado.
"""
import base64
import os
from io import StringIO

from django.apps import apps
from django.core.exceptions import FieldError, ImproperlyConfigured
from django.core.files.base import ContentFile
from django.core.management import call_command
from django.db import connection
from django.test import SimpleTestCase, TestCase, override_settings, tag
from hypothesis import given
from hypothesis import strategies as st
from rest_framework.test import APIClient

from core import encryption
from core.apps import check_encryption_keys
from core.fields import EncryptedFieldMixin, encrypted_columns
from core.models import Bank, BankAccountType
from organizations.testing import make_member, make_organization
from people.models import Person
from properties.models import RiskAssessment
from reconciliation.models import BankMovement, BankStatement


def new_key():
    return base64.b64encode(os.urandom(32)).decode()


def raw(model, column, pk):
    """Lo que hay en la columna, sin pasar por el ORM."""
    with connection.cursor() as cursor:
        cursor.execute(f'SELECT {column} FROM {model._meta.db_table} WHERE {model._meta.pk.column} = %s', [pk])
        return cursor.fetchone()[0]


# Qué datos promete cifrar el RNF01, por modelo. Un campo que salga de aquí deja de estar cifrado.
SENSITIVE = {
    'people.Person': {'email', 'phone', 'account_num'},
    'organizations.Organization': {'phone', 'email', 'billing_email', 'bank_account_number'},
    'properties.RiskAssessment': {'inputs', 'score', 'probability', 'level', 'rent_to_income', 'factors',
                                  'recommendation'},
    'reconciliation.BankMovement': {'description', 'rut', 'reference'},
}


@tag('unit', 'RNF01')
class EncryptionTests(SimpleTestCase):
    @given(st.text())
    def test_any_text_comes_back_and_never_looks_like_itself(self, text):
        stored = encryption.encrypt(text)
        self.assertTrue(encryption.is_encrypted(stored))
        self.assertEqual(encryption.decrypt(stored), text)
        self.assertNotEqual(stored, encryption.encrypt(text))  # nonce al azar

    def test_uses_a_256_bit_key(self):
        self.assertEqual({len(key) for key in encryption._keys()}, {32})

    def test_a_tampered_or_foreign_value_is_not_read(self):
        stored = encryption.encrypt('00012345')
        data = bytearray(base64.b64decode(stored[len(encryption.PREFIX):]))
        data[-1] ^= 1
        for bad in (encryption.PREFIX + base64.b64encode(bytes(data)).decode(), encryption.PREFIX + 'no es base64',
                    encryption.PREFIX):
            with self.subTest(bad=bad[:20]), self.assertRaises(encryption.DecryptionError):
                encryption.decrypt(bad)
        with override_settings(SECRET_KEY='otra'), self.assertRaises(encryption.DecryptionError):
            encryption.decrypt(stored)

    def test_a_value_from_before_the_encryption_is_read_as_is(self):
        self.assertEqual(encryption.decrypt('ana@ejemplo.cl'), 'ana@ejemplo.cl')

    def test_the_key_can_be_defined_later_and_rotated(self):
        derived = encryption.encrypt('uno')
        first, second = new_key(), new_key()
        with override_settings(FIELD_ENCRYPTION_KEYS=first):
            self.assertEqual(encryption.decrypt(derived), 'uno')
            stored = encryption.encrypt('dos')
        with override_settings(FIELD_ENCRYPTION_KEYS=f'{second}, {first}'):
            self.assertEqual(encryption.decrypt(stored), 'dos')
        with override_settings(FIELD_ENCRYPTION_KEYS=second), self.assertRaises(encryption.DecryptionError):
            encryption.decrypt(stored)

    def test_a_bad_key_stops_everything(self):
        for value in ('corta', base64.b64encode(b'x' * 16).decode()):
            with self.subTest(value=value), override_settings(FIELD_ENCRYPTION_KEYS=value), \
                    self.assertRaises(ImproperlyConfigured):
                encryption.encrypt('x')

    def test_the_blind_index_ignores_case_and_needs_the_key(self):
        index = encryption.blind_index('Ana@Ejemplo.cl ')
        self.assertEqual(index, encryption.blind_index('ana@ejemplo.cl'))
        self.assertEqual(encryption.blind_index(''), '')
        with override_settings(FIELD_ENCRYPTION_KEYS=new_key()):
            self.assertNotEqual(index, encryption.blind_index('ana@ejemplo.cl'))

    def test_production_warns_without_its_own_key(self):
        with override_settings(DEBUG=False, FIELD_ENCRYPTION_KEYS=''):
            self.assertEqual([w.id for w in check_encryption_keys(None)], ['core.W001'])
        with override_settings(DEBUG=False, FIELD_ENCRYPTION_KEYS=new_key()):
            self.assertEqual(check_encryption_keys(None), [])

    def test_the_sensitive_fields_are_encrypted_also_in_the_history(self):
        for label, names in SENSITIVE.items():
            model = apps.get_model(label)
            for each in (model, model.history.model):
                with self.subTest(model=each.__name__):
                    self.assertEqual(names, {f.name for f in each._meta.get_fields()
                                             if isinstance(f, EncryptedFieldMixin)})

    def test_an_encrypted_field_cannot_be_unique(self):
        from core.fields import EncryptedCharField

        field = EncryptedCharField(max_length=10, unique=True)
        field.set_attributes_from_name('codigo')
        self.assertIn('core.E001', [error.id for error in field.check()])


@tag('integration', 'RNF01', 'RF01')
class EncryptedPortfolioTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = make_organization('Corredora cifrada', email='contacto@cifrada.cl', phone='+56 2 2345 6789',
                                    billing_email='cobros@cifrada.cl', bank_account_number='000-111-222')
        cls.user = make_member(cls.org, 'titular', role='MASTER')
        cls.bank, _ = Bank.objects.get_or_create(name='Banco Cifrado')
        cls.account_type, _ = BankAccountType.objects.get_or_create(name='Cuenta corriente')
        cls.person = Person.objects.create(
            organization=cls.org, rut='11.111.111-1', name='Ana', surname='Reyes', email='Ana.Reyes@ejemplo.cl',
            phone='+56 9 8765 4321', type='tenant', bank=cls.bank, bank_account_type=cls.account_type,
            account_num='987654321')

    def test_the_database_only_has_encrypted_text(self):
        history = Person.history.get(id=self.person.pk)
        for model, pk in ((Person, self.person.pk), (Person.history.model, history.pk)):
            for column, value in (('email', 'Ana.Reyes@ejemplo.cl'), ('phone', '8765'), ('account_num', '987654321')):
                with self.subTest(model=model.__name__, column=column):
                    stored = raw(model, column, pk)
                    self.assertTrue(encryption.is_encrypted(stored))
                    self.assertNotIn(value, stored)
        for column in encrypted_columns(type(self.org)):
            self.assertTrue(encryption.is_encrypted(raw(type(self.org), column, self.org.pk)), column)

    def test_the_orm_and_the_api_see_the_value(self):
        person = Person.objects.get(pk=self.person.pk)
        self.assertEqual((person.email, person.phone, person.account_num),
                         ('Ana.Reyes@ejemplo.cl', '+56 9 8765 4321', '987654321'))
        client = APIClient()
        client.force_authenticate(self.user)
        data = client.get(f'/api/tenants/{person.public_id}/').data
        self.assertEqual((data['email'], data['account_num']), ('Ana.Reyes@ejemplo.cl', '987654321'))
        self.assertNotIn('email_index', data)

    def test_a_person_is_found_by_the_complete_email(self):
        client = APIClient()
        client.force_authenticate(self.user)
        for query, found in (('?search=ana.reyes@ejemplo.cl', 1), ('?search=reyes ana.reyes@EJEMPLO.cl', 1),
                             ('?email=ana.reyes@ejemplo.cl', 1), ('?search=ana.reyes@', 0), ('?search=reyes', 1),
                             ('?search=soto ana.reyes@ejemplo.cl', 0)):
            with self.subTest(query=query):
                self.assertEqual(client.get(f'/api/tenants/{query}').data['count'], found)
        # Al cambiar el correo, el índice lo sigue aunque se guarde solo ese campo.
        self.person.email = 'nueva@ejemplo.cl'
        self.person.save(update_fields=['email'])
        self.assertEqual(client.get('/api/tenants/?search=nueva@ejemplo.cl').data['count'], 1)

    def test_the_database_refuses_to_search_an_encrypted_field(self):
        with self.assertRaises(FieldError):
            Person.objects.filter(email='ana.reyes@ejemplo.cl').exists()
        with self.assertRaises(FieldError):
            Person.objects.filter(email__icontains='ana').exists()
        self.assertFalse(Person.objects.filter(email='').exists())

    def test_a_risk_assessment_keeps_its_types(self):
        assessment = RiskAssessment.objects.create(
            organization=self.org, person=self.person, inputs={'sueldo_liquido_clp': 1_200_000, 'comuna': 'Ñuñoa'},
            score=12.5, probability=0.1 + 0.2, level='Bajo', rent_to_income=0.35, recommendation='Aprobar',
            factors=[], model_version='v1')
        for column in ('inputs', 'score', 'level', 'recommendation'):
            self.assertTrue(encryption.is_encrypted(raw(RiskAssessment, column, assessment.pk)), column)
        saved = RiskAssessment.objects.get(pk=assessment.pk)
        self.assertEqual((saved.inputs, saved.score, saved.probability, saved.factors),
                         ({'sueldo_liquido_clp': 1_200_000, 'comuna': 'Ñuñoa'}, 12.5, 0.1 + 0.2, []))

    def test_encrypt_fields_moves_everything_to_the_new_key(self):
        statement = BankStatement.objects.create(organization=self.org, original_name='c.csv',
                                                 file=ContentFile(b'fecha;monto\n', name='c.csv'))
        self.addCleanup(lambda: statement.file.storage.delete(statement.file.name))
        movement = BankMovement.objects.create(organization=self.org, statement=statement, row=1, date='2026-12-01',
                                               amount=1, description='ARRIENDO', fingerprint='x')
        key = new_key()
        with override_settings(FIELD_ENCRYPTION_KEYS=key):
            call_command('encrypt_fields', stdout=StringIO())
        # Con otra SECRET_KEY, solo la clave nueva puede abrirlos.
        with override_settings(FIELD_ENCRYPTION_KEYS=key, SECRET_KEY='otra'):
            self.assertEqual(Person.objects.get(pk=self.person.pk).account_num, '987654321')
            self.assertEqual(Person.history.get(id=self.person.pk).phone, '+56 9 8765 4321')
            self.assertEqual(BankMovement.objects.get(pk=movement.pk).description, 'ARRIENDO')
            self.assertEqual(Person.objects.get(email_index=encryption.blind_index('ana.reyes@ejemplo.cl')), self.person)
            with statement.file.storage.open(statement.file.name) as stored:
                self.assertEqual(stored.read(), b'fecha;monto\n')


@tag('integration', 'RNF01', 'RF07')
class EncryptedStatementTests(TestCase):
    def test_the_statement_is_unreadable_on_disk(self):
        statement = BankStatement.objects.create(
            organization=make_organization('Corredora cartola'), original_name='c.csv',
            file=ContentFile('12-12-2026;ANA REYES;11.111.111-1;650000'.encode(), name='c.csv'))
        self.addCleanup(lambda: statement.file.storage.delete(statement.file.name))
        with open(statement.file.path, 'rb') as stored:
            data = stored.read()
        self.assertNotIn(b'ANA REYES', data)
        with BankStatement.objects.get(pk=statement.pk).file.open() as content:
            self.assertIn(b'ANA REYES', content.read())

    def test_a_statement_from_before_the_encryption_is_still_read(self):
        storage = BankStatement._meta.get_field('file').storage
        name = storage.save('statements/antes.csv', ContentFile(b'x'))
        self.addCleanup(lambda: storage.delete(name))
        with open(storage.path(name), 'wb') as target:
            target.write(b'en claro')
        with storage.open(name) as content:
            self.assertEqual(content.read(), b'en claro')
