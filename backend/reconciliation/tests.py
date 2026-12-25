"""
Integración de la conciliación por cartola (RF07): la API con la base de datos.

Subir y validar la cartola, sugerencias por código, RUT y monto, confirmar (una cuota, varias o a mano),
descartar, deshacer, el aislamiento entre corredoras (también con la RLS), los roles, las cuotas sin
efecto y el almacenamiento del plan. Las fechas son relativas a hoy: el resultado no depende del día.
"""
import os
import tempfile
import unittest
from datetime import timedelta
from decimal import Decimal
from types import SimpleNamespace
from unittest import mock

from dateutil.relativedelta import relativedelta
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import TestCase, override_settings, tag
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from core.models import Bank, BankAccountType, UFValue
from documents.models import DocumentVoid
from documents.services import issue_settlement
from organizations.models import PropertyAccess
from organizations.plans import storage_used_bytes
from organizations.rls import app_role, organization_context
from organizations.testing import default_town, make_member, make_organization, make_plan, rut_with_dv, subscribe
from people.models import Person
from properties.models import Payment, Property, PropertyType, Rental

from . import services
from .codes import payment_code
from .models import BankMovement, BankStatement, MovementStatus, ReconciledPayment
from .tests_pdf import bank_page, draw

MEDIA = tempfile.mkdtemp(prefix='nua-cartolas-')


def portfolio(org, tag, rut, price, start, months=6, number=1):
    """Una propiedad arrendada a `rut` con sus cuotas mensuales desde `start`."""
    bank, account = Bank.objects.get_or_create(name='Banco Uno')[0], BankAccountType.objects.get_or_create(name='Vista')[0]
    common = dict(organization=org, email=f'{tag}@ejemplo.cl', phone='+56911111111', bank=bank,
                  bank_account_type=account, account_num='1')
    landlord = Person.objects.create(rut=rut_with_dv(5_000_000 + number), name=f'Dueño {tag}', surname='Paz', type='landlord',
                                     **common)
    tenant = Person.objects.filter(organization=org, rut=rut, type='tenant').first() or Person.objects.create(
        rut=rut, name=f'Arrendatario {tag}', surname='Soto', type='tenant', **common)
    kind = PropertyType.objects.get_or_create(name='Departamento', organization=None)[0]
    prop = Property.objects.create(street_name=f'Calle {tag}', num1=str(100 + number), town=default_town(),
                                   landlord=landlord, property_type=kind, size=50, price_clp=1,
                                   rol_sii=f'{number:04d}-{org.pk:03d}', available=False)
    rental = Rental.objects.create(property=prop, tenant=tenant, price_clp=price, duration_months=months,
                                   start_date=start)
    payments = [Payment.objects.create(rental=rental, due_date=start + relativedelta(months=i), amount=price)
                for i in range(months)]
    return rental, payments


def csv_upload(rows, name='cartola.csv'):
    """Una cartola en .csv: (fecha, descripción, RUT, abono)."""
    lines = ['Banco Uno - Cartola', 'Fecha;Descripción;RUT;Abono;Cargo']
    lines += [f'{day:%d/%m/%Y};{text};{rut};{amount};' for day, text, rut, amount in rows]
    return SimpleUploadedFile(name, ('\n'.join(lines) + '\n').encode('utf-8'), content_type='text/csv')


TENANT_RUT = '12.345.678-5'
OTHER_RUT = '9.876.543-3'


@override_settings(MEDIA_ROOT=MEDIA)
class ReconciliationCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.today = timezone.localdate()
        cls.org = make_organization('Corredora conciliación')
        cls.titular = make_member(cls.org, 'titular_c', role='MASTER')
        # Juan paga $500.000 desde hace dos meses; Ana, $450.000.
        cls.start = cls.today - relativedelta(months=2)
        cls.rental, cls.payments = portfolio(cls.org, 'juan', TENANT_RUT, 500_000, cls.start, number=1)
        cls.rental2, cls.payments2 = portfolio(cls.org, 'ana', OTHER_RUT, 450_000, cls.start, number=2)

    def setUp(self):
        self.client = self.client_for(self.titular)

    @staticmethod
    def client_for(user):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f'Bearer {RefreshToken.for_user(user).access_token}')
        return client

    def upload(self, rows, client=None, name='cartola.csv'):
        return (client or self.client).post(reverse('bank-statement-list'), {'file': csv_upload(rows, name)},
                                            format='multipart')

    def uploaded(self, rows):
        response = self.upload(rows)
        self.assertEqual(response.status_code, 201, response.data)
        return response.data

    def movements(self, **params):
        response = self.client.get(reverse('bank-movement-list'), {'page_size': 100, **params})
        self.assertEqual(response.status_code, 200, response.data)
        return response.data['results']

    def movement(self, row):
        return BankMovement.objects.get(organization=self.org, row=row)

    def action(self, row, name, data=None, client=None):
        url = reverse(f'bank-movement-{name}', args=[self.movement(row).public_id])
        return (client or self.client).post(url, data or {}, format='json')


@tag('integration', 'RF07')
class UploadTests(ReconciliationCase):
    def test_upload_reads_credits_and_counts_the_file_for_the_plan(self):
        before = storage_used_bytes(self.org)
        data = self.uploaded([(self.start, 'TEF Juan', TENANT_RUT, '500.000'),
                              (self.start, 'Pago luz', '', '-30.000')])
        self.assertEqual((data['movements_count'], data['debits_skipped'], data['duplicates_skipped']), (1, 1, 0))
        self.assertEqual(data['counts'], {'suggested': 1, 'unmatched': 0, 'reconciled': 0, 'discarded': 0,
                                          'exact': 1})
        self.assertEqual(data['created_by_name'], self.titular.email)
        statement = BankStatement.objects.get(public_id=data['id'])
        self.assertEqual(statement.organization, self.org)
        self.assertGreater(statement.file_size, 0)
        self.assertNotIn('cartola', statement.file.name)  # nombre al azar
        self.assertEqual(storage_used_bytes(self.org), before + statement.file_size)

    def test_the_same_credits_are_not_imported_twice(self):
        rows = [(self.start, 'TEF Juan', TENANT_RUT, '500.000'), (self.start, 'TEF Juan', TENANT_RUT, '500.000')]
        self.assertEqual(self.uploaded(rows)['movements_count'], 2)  # dos abonos iguales el mismo día
        again = self.upload(rows)
        self.assertEqual(again.status_code, 400)
        self.assertIn('ya se habían importado', str(again.data['file']))
        overlap = self.uploaded(rows + [(self.start + timedelta(days=1), 'TEF Ana', OTHER_RUT, '450.000')])
        self.assertEqual((overlap['movements_count'], overlap['duplicates_skipped']), (1, 2))
        self.assertEqual(BankMovement.objects.filter(organization=self.org).count(), 3)

    def test_invalid_files_are_rejected(self):
        no_file = self.client.post(reverse('bank-statement-list'), {}, format='multipart')
        self.assertEqual(no_file.status_code, 400)
        pdf = self.client.post(reverse('bank-statement-list'), {
            'file': SimpleUploadedFile('cartola.pdf', b'%PDF-1.4', content_type='application/pdf')}, format='multipart')
        self.assertEqual(pdf.status_code, 400)
        self.assertIn('puede estar dañado', str(pdf.data['file']))
        image = self.client.post(reverse('bank-statement-list'), {
            'file': SimpleUploadedFile('comprobante.jpg', b'\xff\xd8', content_type='image/jpeg')}, format='multipart')
        self.assertIn('.pdf, .xlsx o .csv', str(image.data['file']))
        future = self.upload([(self.today + timedelta(days=3), 'TEF', TENANT_RUT, '500.000')])
        self.assertEqual(future.status_code, 400)
        self.assertFalse(BankStatement.objects.exists())

    def upload_pdf(self, rows):
        """rows: (día, glosa, documento, cargo, abono, saldo), como la cartola en PDF del banco."""
        page = bank_page([(f'{day:%d/%m}', text, 'INTERNET', number, debit, credit, balance)
                          for day, text, number, debit, credit, balance in rows],
                         preamble=[(40, 0, f'Período al {self.today:%d/%m/%Y}', 'l')])
        return self.client.post(reverse('bank-statement-list'), {
            'file': SimpleUploadedFile('cartola.pdf', draw([page]), content_type='application/pdf')}, format='multipart')

    def test_a_pdf_statement_follows_the_same_steps(self):
        code = payment_code(self.rental2)
        response = self.upload_pdf([(self.start, f'TRASPASO DE:JUAN {TENANT_RUT}', '991', '', '500.000', '1.500.000'),
                                    (self.start, 'TRASPASO A:LUZ', '992', '30.000', '', '1.470.000'),
                                    (self.start, f'TRASPASO DE:ANA {code}', '993', '', '450.000', '1.920.000')])
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual((response.data['movements_count'], response.data['debits_skipped']), (2, 1))
        self.assertEqual(response.data['counts']['exact'], 2)
        statement = BankStatement.objects.get(public_id=response.data['id'])
        self.assertTrue(statement.file.name.endswith('.pdf'))
        with open(statement.file.path, 'rb') as stored:
            self.assertNotIn(b'%PDF', stored.read(20))  # queda cifrada en el disco (RNF01)
        self.assertEqual([m['suggestions'][0]['rule'] for m in self.movements(ordering='date')], ['rut', 'code'])
        self.assertEqual(self.action(1, 'confirm').status_code, 200)
        self.payments[0].refresh_from_db()
        self.assertEqual((self.payments[0].payment_date, self.payments[0].payment_method), (self.start, 'Transferencia'))

    def test_the_pdf_and_the_spreadsheet_of_the_same_month_are_not_added_twice(self):
        # Las glosas cambian de un formato a otro: los une el RUT, el nombre, el código de pago o el número de operación.
        code = payment_code(self.rental)
        day = self.start + timedelta(days=1)
        self.uploaded([(self.start, 'Transferencia Juan', TENANT_RUT, '500.000'), (day, 'Ana', OTHER_RUT, '450.000'),
                       (day, 'Transf. Camila Rojas Pérez', '', '320.000'), (day, f'Arriendo {code}', '', '330.000'),
                       (day, 'Transferencia recibida', '', '340.000')])
        same = [(self.start, f'TRASPASO DE:JUAN {TENANT_RUT}', '991', '', '500.000', ''),
                (day, f'TRASPASO DE:ANA {OTHER_RUT}', '992', '', '450.000', ''),
                (day, 'TRASPASO DE:CAMILA ROJAS', '993', '', '320.000', ''), (day, f'TEF {code}', '996', '', '330.000', '')]
        again = self.upload_pdf(same)
        self.assertEqual(again.status_code, 400)
        self.assertIn('ya se habían importado', str(again.data['file']))
        # Otro RUT, un segundo abono igual y uno sin nada en común (puede ser de otra cuenta) sí se agregan.
        more = self.upload_pdf([*same, (day, f'TRASPASO DE:JUAN {TENANT_RUT}', '994', '', '450.000', ''),
                                (self.start, f'TRASPASO DE:JUAN {TENANT_RUT}', '995', '', '500.000', ''),
                                (day, 'TRASPASO DE:EVA SOTO', '997', '', '340.000', '')])
        self.assertEqual((more.data['movements_count'], more.data['duplicates_skipped']), (3, 4))
        by_reference = SimpleNamespace(rut='', reference='0000991', description='x')
        self.assertTrue(services._same_credit(by_reference, SimpleNamespace(rut='', reference='991', description='y')))

    def test_row_errors_are_reported(self):
        data = self.uploaded([(self.start, 'TEF Juan', TENANT_RUT, '500.000'), (self.start, 'Roto', '', 'abc')])
        self.assertEqual(data['row_errors_count'], 1)
        self.assertEqual(data['row_errors'], [{'row': 4, 'message': 'Monto ilegible.'}])

    def test_storage_limit_of_the_plan(self):
        self.org.max_storage_mb = 0
        self.org.save()
        response = self.upload([(self.start, 'TEF Juan', TENANT_RUT, '500.000')])
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.data['code'], 'plan_limit')
        self.assertFalse(BankStatement.objects.exists())

    def test_a_statement_with_reconciled_credits_is_not_deleted(self):
        data = self.uploaded([(self.start, 'TEF Juan', TENANT_RUT, '500.000')])
        url = reverse('bank-statement-detail', args=[data['id']])
        self.assertEqual(self.action(3, 'confirm').status_code, 200)
        response = self.client.delete(url)
        self.assertEqual(response.status_code, 400)
        self.assertIn('deshaz', response.data['detail'])
        self.assertEqual(self.action(3, 'undo').status_code, 200)
        statement = BankStatement.objects.get(public_id=data['id'])
        path = statement.file.path
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertFalse(BankMovement.objects.filter(organization=self.org).exists())
        self.assertFalse(os.path.exists(path))


@tag('integration', 'RF07')
class SuggestionTests(ReconciliationCase):
    def test_rules_code_rut_amount_and_unmatched(self):
        jan, ana_jan, ana_feb = self.payments[0], self.payments2[0], self.payments2[1]
        self.uploaded([
            (jan.due_date + timedelta(days=1), 'Transferencia', TENANT_RUT, '500.000'),                  # fila 3
            (ana_jan.due_date, f'arriendo {payment_code(self.rental2)}', '', '450.000'),                  # fila 4
            (ana_feb.due_date, 'TEF sin datos', '', '450.000'),                                          # fila 5
            (self.today, 'Otro ingreso', '', '123.456'),                                                  # fila 6
        ])
        rows = {m['row']: m for m in self.movements()}
        self.assertEqual([(rows[r]['status'], rows[r]['exact']) for r in (3, 4, 5, 6)],
                         [('suggested', True), ('suggested', True), ('suggested', False), ('unmatched', False)])
        rut, code, amount = rows[3]['suggestions'][0], rows[4]['suggestions'][0], rows[5]['suggestions'][0]
        self.assertEqual((rut['rule'], rut['total']), ('rut', 500_000))
        self.assertEqual(rut['installments'][0]['id'], str(jan.public_id))
        self.assertEqual(rut['installments'][0]['rental']['payment_code'], payment_code(self.rental))
        self.assertEqual(rut['installments'][0]['tenant']['full_name'], 'Arrendatario juan Soto')
        self.assertEqual((code['rule'], code['installments'][0]['id']), ('code', str(ana_jan.public_id)))
        self.assertEqual((amount['rule'], amount['installments'][0]['id']), ('amount', str(ana_feb.public_id)))

        self.assertEqual([m['row'] for m in self.movements(status='unmatched')], [6])
        self.assertEqual(len(self.movements(status='suggested')), 3)
        self.assertEqual(self.client.get(reverse('bank-movement-list'), {'status': 'raro'}).status_code, 400)

    def test_installments_without_effect_are_never_suggested(self):
        """Cuotas sin efecto (contrato finalizado): ni sugeridas ni aceptadas a mano."""
        ended_on = self.payments[1].due_date
        Rental.objects.filter(pk=self.rental.pk).update(active=False, ended_on=ended_on)
        self.uploaded([(self.payments[1].due_date, 'TEF', TENANT_RUT, '500.000'),
                       (self.payments[0].due_date, 'TEF', TENANT_RUT, '500.000')])
        rows = {m['row']: m for m in self.movements()}
        self.assertEqual(rows[4]['suggestions'][0]['installments'][0]['id'], str(self.payments[0].public_id))
        self.assertEqual(rows[3]['status'], 'unmatched')  # la única vigente quedó para el abono anterior
        manual = self.action(3, 'confirm', {'payments': [str(self.payments[1].public_id)]})
        self.assertEqual(manual.status_code, 400)
        self.assertIsNone(Payment.objects.get(pk=self.payments[1].pk).payment_date)

    def test_suggestions_follow_payments_registered_by_hand(self):
        self.uploaded([(self.payments[0].due_date, 'TEF', TENANT_RUT, '500.000')])
        Payment.objects.filter(pk=self.payments[0].pk).update(payment_date=self.payments[0].due_date)
        suggestion = self.movements()[0]['suggestions'][0]
        self.assertEqual(suggestion['installments'][0]['id'], str(self.payments[1].public_id))


@tag('integration', 'RF07')
class ConfirmTests(ReconciliationCase):
    def test_confirming_registers_the_payment_like_by_hand(self):
        jan = self.payments[0]
        paid_on = jan.due_date + timedelta(days=1)
        self.uploaded([(paid_on, 'TEF', TENANT_RUT, '500.000')])
        response = self.action(3, 'confirm')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual((response.data['status'], response.data['rule']), ('reconciled', 'rut'))
        self.assertEqual(response.data['payments'][0]['id'], str(jan.public_id))
        jan.refresh_from_db()
        self.assertEqual((jan.payment_date, jan.payment_method), (paid_on, 'Transferencia'))
        self.assertTrue(jan.history.filter(payment_date=paid_on).exists())  # queda en el historial
        # Igual que un pago registrado a mano: no se borra.
        deleted = self.client.delete(reverse('payment-detail', args=[jan.public_id]))
        self.assertEqual(deleted.status_code, 400)
        # Confirmar dos veces: el estado cambió (409).
        self.assertEqual(self.action(3, 'confirm').status_code, 409)
        statement = self.client.get(reverse('bank-statement-detail', args=[self.movement(3).statement.public_id]))
        self.assertEqual(statement.data['counts']['reconciled'], 1)

    def test_one_transfer_pays_several_installments(self):
        self.uploaded([(self.payments[1].due_date, 'TEF dos meses', TENANT_RUT, '1.000.000')])
        response = self.action(3, 'confirm')
        self.assertEqual(response.status_code, 200, response.data)
        paid = Payment.objects.filter(rental=self.rental, payment_date__isnull=False).order_by('due_date')
        self.assertEqual(list(paid), self.payments[:2])
        self.assertEqual(ReconciledPayment.objects.filter(movement=self.movement(3)).count(), 2)

    def test_assign_by_hand_with_the_exact_amount_of_one_contract(self):
        self.uploaded([(self.today, 'Depósito en efectivo', '', '950.000')])
        self.assertEqual(self.movements()[0]['status'], 'unmatched')
        without = self.action(3, 'confirm')
        self.assertEqual(without.status_code, 400)
        self.assertIn('asígnalo', without.data['detail'])
        mixed = self.action(3, 'confirm', {'payments': [str(self.payments[0].public_id),
                                                         str(self.payments2[0].public_id)]})
        self.assertEqual(mixed.status_code, 400)
        self.assertIn('mismo contrato', mixed.data['detail'])
        wrong = self.action(3, 'confirm', {'payments': [str(self.payments[0].public_id)]})
        self.assertEqual(wrong.status_code, 400)
        self.assertIn('$950.000', wrong.data['detail'])
        bad = self.action(3, 'confirm', {'payments': ['no-es-un-uuid']})
        self.assertEqual(bad.status_code, 400)
        Payment.objects.filter(pk=self.payments2[0].pk).update(amount=950_000)
        ok = self.action(3, 'confirm', {'payments': [str(self.payments2[0].public_id)]})
        self.assertEqual((ok.status_code, ok.data['rule']), (200, 'manual'))

    def test_ambiguous_suggestion_needs_a_choice(self):
        # Dos cuotas de $450.000 vencen el mismo día y el abono no trae RUT ni código.
        rental3, payments3 = portfolio(self.org, 'eva', '7.654.321-6', 450_000, self.start, number=3)
        self.uploaded([(self.payments2[0].due_date, 'TEF', '', '450.000')])
        self.assertEqual(len(self.movements()[0]['suggestions']), 2)
        self.assertEqual(self.action(3, 'confirm').status_code, 400)
        chosen = self.action(3, 'confirm', {'payments': [str(payments3[0].public_id)]})
        self.assertEqual((chosen.status_code, chosen.data['rule']), (200, 'amount'))

    def test_confirm_exact_only_takes_code_or_rut(self):
        statement = self.uploaded([
            (self.payments[0].due_date, 'TEF', TENANT_RUT, '500.000'),
            (self.payments2[0].due_date, f'pago {payment_code(self.rental2)}', '', '450.000'),
            (self.payments2[1].due_date, 'TEF', '', '450.000'),
        ])
        response = self.client.post(reverse('bank-statement-confirm-exact', args=[statement['id']]))
        self.assertEqual(response.data, {'confirmed': 2})
        self.assertEqual([m['row'] for m in self.movements(status='reconciled')], [3, 4])
        self.assertEqual([m['row'] for m in self.movements(status='suggested')], [5])

    def test_discard_and_restore(self):
        self.uploaded([(self.today, 'Intereses', '', '1.234')])
        self.assertEqual(self.action(3, 'discard').data['status'], 'discarded')
        self.assertEqual(self.action(3, 'discard').status_code, 409)
        self.assertEqual(self.action(3, 'confirm').status_code, 409)
        self.assertEqual([m['row'] for m in self.movements(status='discarded')], [3])
        self.assertEqual(self.action(3, 'restore').data['status'], 'unmatched')
        self.assertEqual(self.action(3, 'restore').status_code, 409)

    def test_undo_voids_the_registration_and_reopens(self):
        self.uploaded([(self.payments[0].due_date, 'TEF', TENANT_RUT, '500.000')])
        self.action(3, 'confirm')
        self.assertEqual(self.action(3, 'undo').data['status'], 'suggested')
        self.assertIsNone(Payment.objects.get(pk=self.payments[0].pk).payment_date)
        self.assertFalse(ReconciledPayment.objects.exists())
        self.assertEqual(self.action(3, 'undo').status_code, 409)

    def test_voiding_a_reconciled_payment_by_hand_reopens_its_credit(self):
        self.uploaded([(self.payments[1].due_date, 'TEF', TENANT_RUT, '1.000.000')])
        self.action(3, 'confirm')
        response = self.client.patch(reverse('payment-detail', args=[self.payments[0].public_id]),
                                     {'payment_date': None}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        movement = self.movement(3)
        self.assertEqual((movement.status, movement.links.count()), (MovementStatus.OPEN, 0))
        # La otra cuota que pagó sigue pagada; el abono ya no calza con lo pendiente.
        self.assertIsNotNone(Payment.objects.get(pk=self.payments[1].pk).payment_date)

    def test_a_concurrent_registration_is_a_conflict(self):
        self.uploaded([(self.payments[0].due_date, 'TEF', TENANT_RUT, '500.000')])
        from . import services
        matches = services.OpenMatches(self.org.pk)
        Payment.objects.filter(pk=self.payments[0].pk).update(payment_date=self.today)
        with self.assertRaises(services.ReconciliationError) as error:
            services.confirm(self.movement(3), self.titular, matches=matches)
        self.assertTrue(error.exception.conflict)


@tag('integration', 'RF07', 'RF02')
class IsolationAndRolesTests(ReconciliationCase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        # Otra corredora con un arrendatario del mismo RUT y una cuota idéntica.
        cls.org_b = make_organization('Corredora B conciliación')
        cls.titular_b = make_member(cls.org_b, 'titular_b_c', role='MASTER')
        cls.rental_b, cls.payments_b = portfolio(cls.org_b, 'juanb', TENANT_RUT, 500_000, cls.start, number=9)

    def test_suggestions_only_use_the_organizations_installments(self):
        self.uploaded([(self.payments[0].due_date, 'TEF', TENANT_RUT, '500.000')])
        ids = {i['id'] for s in self.movements()[0]['suggestions'] for i in s['installments']}
        self.assertEqual(ids, {str(self.payments[0].public_id)})
        foreign = self.action(3, 'confirm', {'payments': [str(self.payments_b[0].public_id)]})
        self.assertEqual(foreign.status_code, 400)
        self.assertIsNone(Payment.objects.get(pk=self.payments_b[0].pk).payment_date)

    def test_another_organization_does_not_see_or_touch_the_statement(self):
        data = self.uploaded([(self.payments[0].due_date, 'TEF', TENANT_RUT, '500.000')])
        other = self.client_for(self.titular_b)
        self.assertEqual(other.get(reverse('bank-statement-list')).data['count'], 0)
        self.assertEqual(other.get(reverse('bank-movement-list')).data['count'], 0)
        self.assertEqual(other.get(reverse('bank-statement-detail', args=[data['id']])).status_code, 404)
        self.assertEqual(self.action(3, 'confirm', client=other).status_code, 404)
        self.assertEqual(other.delete(reverse('bank-statement-detail', args=[data['id']])).status_code, 404)
        # Su misma cartola sí se importa en su corredora (la huella es por corredora).
        self.assertEqual(self.upload([(self.payments[0].due_date, 'TEF', TENANT_RUT, '500.000')], client=other)
                         .status_code, 201)

    @unittest.skipUnless(connection.vendor == 'postgresql', 'La RLS es de PostgreSQL')
    def test_row_level_security_hides_other_organizations(self):
        self.uploaded([(self.payments[0].due_date, 'TEF', TENANT_RUT, '500.000')])
        self.action(3, 'confirm')
        with app_role(), organization_context(self.org_b):
            for model in (BankStatement, BankMovement, ReconciledPayment):
                self.assertEqual(model.objects.count(), 0, model.__name__)
        with app_role(), organization_context(self.org):
            self.assertEqual(ReconciledPayment.objects.count(), 1)

    def test_guest_reads_but_does_not_reconcile(self):
        self.uploaded([(self.payments[0].due_date, 'TEF', TENANT_RUT, '500.000')])
        guest = self.client_for(make_member(self.org, 'invitado_c', role='GUEST'))
        self.assertEqual(guest.get(reverse('bank-movement-list')).status_code, 200)
        self.assertEqual(self.action(3, 'confirm', client=guest).status_code, 403)
        self.assertEqual(self.upload([(self.today, 'x', '', '1')], client=guest).status_code, 403)

    def test_a_broker_who_sees_only_his_properties_cannot_use_it(self):
        Organization = type(self.org)
        Organization.objects.filter(pk=self.org.pk).update(property_access=PropertyAccess.ASSIGNED)
        broker = self.client_for(make_member(self.org, 'corredor_c', role='USER'))
        response = broker.get(reverse('bank-statement-list'))
        self.assertEqual(response.status_code, 403)
        self.assertIn('toda la cartera', str(response.data['detail']))

    def test_a_suspended_account_reads_only(self):
        self.uploaded([(self.payments[0].due_date, 'TEF', TENANT_RUT, '500.000')])
        subscribe(self.org, make_plan(), status='suspended')
        self.assertEqual(self.client.get(reverse('bank-movement-list')).status_code, 200)
        response = self.action(3, 'confirm')
        self.assertEqual((response.status_code, response.data['code']), (403, 'organization_suspended'))


@tag('integration', 'RF07')
class PaymentCodeApiTests(ReconciliationCase):
    def test_the_rental_shows_its_payment_code(self):
        response = self.client.get(reverse('rental-detail', args=[self.rental.public_id]))
        self.assertEqual(response.data['payment_code'], payment_code(self.rental))
        self.assertRegex(response.data['payment_code'], r'^NUA-[0-9A-F]{8}$')


@tag('integration', 'RF07', 'RF05')
class UFContractTests(ReconciliationCase):
    """Un contrato en UF: el abono paga la cuota a la UF del vencimiento o, si llegó antes, a la de ese día."""

    def setUp(self):
        super().setUp()
        cache.clear()
        for patch in (mock.patch('core.uf_utils.get_uf_value', return_value=None),
                      mock.patch('core.uf_utils.fetch_uf_series', return_value={})):
            patch.start()
            self.addCleanup(patch.stop)
        # La cuota vence en 5 días; hoy la UF vale 40.000 y hace dos días, 39.900.
        self.due, self.early = self.today + timedelta(days=5), self.today - timedelta(days=2)
        for day, value in ((self.today, 40000), (self.early, 39900)):
            UFValue.objects.create(date=day, value=value)
        self.uf_rut = rut_with_dv(15_000_001)
        self.uf_rental, _ = portfolio(self.org, 'uf', self.uf_rut, 800_000, self.due, months=2, number=3)
        Rental.objects.filter(pk=self.uf_rental.pk).update(is_uf=True, price_uf=20)
        self.uf_rental.payments.update(amount_uf=20, uf_value=40000, uf_date=self.today)

    def first(self):
        return self.uf_rental.payments.order_by('due_date').first()

    def test_an_early_deposit_matches_at_the_uf_of_its_day(self):
        self.uploaded([(self.early, 'TEF', self.uf_rut, '798.000')])
        suggestion = self.movements()[0]['suggestions'][0]
        self.assertEqual((suggestion['total'], suggestion['installments'][0]['amount']), (798_000, 798_000))
        response = self.action(3, 'confirm')
        self.assertEqual(response.status_code, 200, response.data)
        paid = self.first()
        self.assertEqual((paid.amount, paid.uf_date, paid.payment_date), (798_000, self.early, self.early))
        # Deshacer la devuelve a la estimación con la UF de hoy.
        self.assertEqual(self.action(3, 'undo').status_code, 200)
        self.assertEqual((self.first().amount, self.first().estimated), (800_000, True))

    def test_the_estimate_of_another_day_does_not_match(self):
        self.uploaded([(self.early, 'TEF', self.uf_rut, '800.000')])
        self.assertEqual(self.movements()[0]['status'], 'unmatched')
        by_hand = self.action(3, 'confirm', {'payments': [str(self.first().public_id)]})
        self.assertEqual(by_hand.status_code, 400)
        self.assertIn('$798.000', by_hand.data['detail'])

    def test_a_due_installment_matches_its_fixed_amount_whatever_the_day(self):
        self.uf_rental.payments.filter(pk=self.first().pk).update(
            due_date=self.early, uf_date=self.early, uf_value=39900, amount=798_000)
        self.uploaded([(self.today, 'TEF', self.uf_rut, '798.000')])
        self.assertEqual(self.action(3, 'confirm').status_code, 200)
        self.assertEqual((self.first().amount, self.first().payment_date), (798_000, self.today))

    def test_if_the_amount_changes_when_it_is_fixed_the_payment_is_not_registered(self):
        """La UF del vencimiento no estaba y aparece al confirmar: la cuota ya no vale lo que se sugirió."""
        due = self.today - timedelta(days=1)
        self.uf_rental.payments.filter(pk=self.first().pk).update(due_date=due)
        self.uploaded([(self.today, 'TEF', self.uf_rut, '800.000')])
        self.assertEqual(self.movements()[0]['status'], 'suggested')
        with mock.patch('properties.uf_canon.get_uf_values', side_effect=[{}, {due: Decimal('39950')}]):
            response = self.action(3, 'confirm')
        self.assertEqual(response.status_code, 409, response.data)
        self.assertIsNone(self.first().payment_date)


@tag('integration', 'RF07', 'RF08')
class LateFeeStatementTests(ReconciliationCase):
    """Un abono puede traer la multa del contrato: registra las dos cosas y emite el comprobante."""

    def setUp(self):
        super().setUp()
        Rental.objects.filter(pk=self.rental.pk).update(late_fee_type='fixed', late_fee_value=20_000)
        self.payment = self.payments[0]
        self.paid = self.payment.due_date + timedelta(days=10)

    def confirm(self, amount):
        self.uploaded([(self.paid, 'TEF Juan', TENANT_RUT, amount)])
        response = self.action(3, 'confirm')
        self.assertEqual(response.status_code, 200, response.data)
        self.payment.refresh_from_db()

    def test_rent_plus_fee(self):
        self.confirm('520.000')
        self.assertEqual((self.payment.payment_date, self.payment.late_fee, self.payment.late_fee_waived),
                         (self.paid, 20_000, 0))
        receipt = self.payment.documents.get()
        self.assertEqual(receipt.total, 520_000)
        self.assertEqual(self.action(3, 'undo').status_code, 200)
        self.payment.refresh_from_db()
        self.assertEqual((self.payment.payment_date, self.payment.late_fee), (None, 0))
        self.assertTrue(DocumentVoid.objects.filter(document=receipt).exists())

    def test_only_the_rent_leaves_the_fee_uncollected(self):
        self.confirm('500.000')
        self.assertEqual((self.payment.late_fee, self.payment.late_fee_waived), (0, 20_000))

    def test_a_settled_payment_is_not_undone(self):
        self.confirm('520.000')
        issue_settlement(self.rental.property.landlord, self.paid.replace(day=1), self.titular, self.today)
        response = self.action(3, 'undo')
        self.assertIn(response.status_code, (400, 409))
        self.assertIn('L-000001', str(response.data['detail']))
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.payment_date, self.paid)
