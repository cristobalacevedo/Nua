"""
Multas por atraso, comprobantes de pago y liquidaciones a propietarios (RF08), por la API y con la base de datos.
Las fechas son fijas y "hoy" es el 15 de diciembre de 2026.
"""
from datetime import date, datetime, timedelta, timezone as tz
from decimal import Decimal
from unittest import mock

from django.db import transaction
from django.db.utils import ProgrammingError
from django.test import TestCase, tag
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from organizations.models import PropertyAccess
from organizations.rls import app_role, organization_context
from organizations.testing import make_member, make_organization
from organizations.tests_history_guard import privileges
from organizations.tests_isolation import build_portfolio
from properties.models import Expense, Payment, Rental

from .content import commission, content_hash
from .models import AppendOnlyModel, DocumentVoid, IssuedDocument
from .pdf import render

NOW = datetime(2026, 12, 15, 15, 0, tzinfo=tz.utc)


class DocumentsCase(TestCase):
    """Un propietario con una propiedad arrendada en $500.000, con multa de 0,5 % por día y 5 días de gracia."""

    @classmethod
    def setUpClass(cls):
        # La cartera se crea el día antes: su historial queda en orden.
        with mock.patch('django.utils.timezone.now', return_value=NOW - timedelta(days=1)):
            super().setUpClass()

    @classmethod
    def setUpTestData(cls):
        cls.org = make_organization('Corredora documentos')
        cls.titular = make_member(cls.org, 'doc-titular', role='MASTER', first_name='Carla', last_name='Fuentes')
        cls.portfolio = build_portfolio(cls.org, 'd')
        cls.landlord, cls.property = cls.portfolio['landlord'], cls.portfolio['property']
        cls.property.management_fee_percent = Decimal('8.00')
        cls.property.save()
        Payment.objects.all().hard_delete()
        Expense.objects.all().hard_delete()
        IssuedDocument.objects.all().hard_delete()
        cls.rental = cls.portfolio['rental']
        Rental.objects.filter(pk=cls.rental.pk).update(late_fee_type='daily', late_fee_value=Decimal('0.50'),
                                                       late_fee_grace_days=5)
        cls.october, cls.november, cls.december = (
            Payment.objects.create(rental=cls.rental, due_date=date(2026, month, 5), amount=500_000)
            for month in (10, 11, 12))
        cls.expense = Expense.objects.create(property=cls.property, description='Gasfiter', category='Reparación',
                                             amount=35_000, date=date(2026, 11, 20))

    def setUp(self):
        clock = mock.patch('django.utils.timezone.now', return_value=NOW)
        clock.start()
        self.addCleanup(clock.stop)
        self.client = self.as_(self.titular)

    def as_(self, user):
        client = APIClient()
        client.force_authenticate(user)
        return client

    def pay(self, payment, day, client=None, **extra):
        return (client or self.client).patch(reverse('payment-detail', args=[payment.public_id]), {
            'payment_date': day, 'payment_method': 'Transferencia', **extra}, format='json')

    def annul(self, payment):
        return self.client.patch(reverse('payment-detail', args=[payment.public_id]), {'payment_date': None}, format='json')

    def receipts(self, payment):
        return list(IssuedDocument.objects.filter(payment=payment).order_by('number'))

    def settle(self, month, client=None):
        return (client or self.client).post(reverse('document-list'), {
            'landlord': str(self.landlord.public_id), 'month': month}, format='json')


@tag('integration', 'RF08')
class LateFeeApiTests(DocumentsCase):
    def test_a_late_payment_charges_the_clause_of_the_contract(self):
        response = self.pay(self.november, '2026-11-18')  # 13 días de atraso, 5 de gracia: 8 días al 0,5 %
        self.assertEqual((response.data['amount'], response.data['late_fee'], response.data['late_fee_waived']),
                         (500_000, 20_000, 0))
        self.assertEqual(self.pay(self.december, '2026-12-10').data['late_fee'], 0)  # dentro de la gracia

    def test_the_broker_can_waive_it_and_it_stays_on_record(self):
        response = self.pay(self.november, '2026-11-18', charge_late_fee=False)
        self.assertEqual((response.data['late_fee'], response.data['late_fee_waived']), (0, 20_000))
        # Corregir la fecha recalcula y respeta que no se cobra; cobrarla después también se puede.
        response = self.pay(self.november, '2026-11-20')
        self.assertEqual((response.data['late_fee'], response.data['late_fee_waived']), (0, 25_000))
        response = self.client.patch(reverse('payment-detail', args=[self.november.public_id]),
                                     {'charge_late_fee': True}, format='json')
        self.assertEqual((response.data['late_fee'], response.data['late_fee_waived']), (25_000, 0))
        response = self.annul(self.november)
        self.assertEqual((response.data['late_fee'], response.data['late_fee_waived']), (0, 0))

    def test_an_unpaid_installment_shows_what_it_owes_today_and_the_fee_cannot_be_written(self):
        response = self.client.get(reverse('payment-detail', args=[self.november.public_id]))
        self.assertEqual(response.data['late_fee_due'], 87_500)  # 40 días, 35 después de la gracia
        response = self.client.patch(reverse('payment-detail', args=[self.november.public_id]), {'late_fee': 1},
                                     format='json')
        self.assertEqual(response.data['late_fee'], 0)
        rental = self.client.get(reverse('rental-detail', args=[self.rental.public_id])).data
        self.assertEqual([row['late_fee_due'] for row in rental['schedule']], [165_000, 87_500, 12_500])
        self.assertEqual(rental['next_installment']['late_fee_due'], 165_000)

    def test_the_clause_is_validated_and_cannot_change_later(self):
        self.client.patch(reverse('rental-detail', args=[self.rental.public_id]), {'active': False}, format='json')
        body = {'property': str(self.property.public_id), 'tenant': str(self.portfolio['tenant'].public_id),
                'price_clp': 500_000, 'duration_months': 2, 'start_date': '2026-12-15'}
        bad = [
            ({'late_fee_type': 'daily'}, 'late_fee_value'),
            ({'late_fee_type': 'daily', 'late_fee_value': '5.01'}, 'late_fee_value'),
            ({'late_fee_type': 'fixed', 'late_fee_value': '0'}, 'late_fee_value'),
            ({'late_fee_type': 'fixed', 'late_fee_value': '100.5'}, 'late_fee_value'),
            ({'late_fee_type': 'fixed', 'late_fee_value': '100', 'late_fee_grace_days': 31}, 'late_fee_grace_days'),
            ({'late_fee_type': 'otra', 'late_fee_value': '100'}, 'late_fee_type'),
        ]
        for extra, field in bad:
            with self.subTest(extra=extra):
                response = self.client.post(reverse('rental-list'), {**body, **extra}, format='json')
                self.assertEqual((response.status_code, list(response.data)), (400, [field]))
        created = self.client.post(reverse('rental-list'), {**body, 'late_fee_type': 'fixed', 'late_fee_value': '20000'},
                                   format='json')
        self.assertEqual((created.status_code, created.data['late_fee_grace_days']), (201, 0), created.data)
        for change in ({'late_fee_value': '1'}, {'late_fee_type': ''}, {'late_fee_grace_days': 9}):
            with self.subTest(change=change):
                response = self.client.patch(reverse('rental-detail', args=[created.data['id']]), change, format='json')
                self.assertEqual(response.status_code, 400)

    def test_the_month_cash_includes_the_fees(self):
        self.pay(self.november, '2026-12-01')
        stats = self.client.get(reverse('dashboard-stats-list')).data
        self.assertEqual(stats['kpis']['cash_received'], 552_500)
        self.assertIn(552_500, [m['amount'] for m in stats['movements']])
        self.assertEqual(stats['receivables'][0]['late_fee_due'], 12_500)


@tag('integration', 'RF08', 'RF11')
class ReceiptTests(DocumentsCase):
    def test_registering_a_payment_issues_its_receipt(self):
        self.pay(self.november, '2026-11-18')
        receipt, = self.receipts(self.november)
        self.assertEqual((receipt.code, receipt.total, receipt.issued_by), ('C-000001', 520_000, self.titular))
        self.assertEqual(receipt.content['installment'], {'number': 2, 'of': 3, 'month': 'noviembre de 2026',
                                                          'due_date': '2026-11-05'})
        self.assertEqual(receipt.content['contract']['late_fee_clause'],
                         '0,5 % del arriendo por día de atraso, con 5 días de gracia')
        response = self.client.get(reverse('payment-receipt', args=[self.november.public_id]))
        self.assertEqual((response.status_code, response['Content-Type']), (200, 'application/pdf'))
        self.assertIn('comprobante-C-000001.pdf', response['Content-Disposition'])
        self.assertTrue(response.content.startswith(b'%PDF'))
        self.assertEqual(len(self.receipts(self.november)), 1)

    def test_the_receipt_does_not_change_when_the_data_does(self):
        self.pay(self.november, '2026-11-18')
        receipt, = self.receipts(self.november)
        before = render(receipt)
        self.property.street_name = 'Otra calle'
        self.property.save()
        self.landlord.name = 'Otra dueña'
        self.landlord.save()
        self.assertEqual(render(IssuedDocument.objects.get(pk=receipt.pk)), before)
        self.assertEqual(receipt.content_hash, content_hash(receipt.content))

    def test_correcting_or_annulling_the_payment_voids_it_and_never_reuses_the_number(self):
        self.pay(self.november, '2026-11-18')
        self.pay(self.november, '2026-11-19')
        self.pay(self.november, '2026-11-19')  # nada cambió: el mismo comprobante
        self.annul(self.november)
        first, second = self.receipts(self.november)
        self.assertEqual((first.void.reason, second.void.reason),
                         ('Se corrigió el registro del pago.', 'Se anuló el registro del pago.'))
        self.assertEqual(second.void.voided_by, self.titular)
        self.assertEqual(self.client.get(reverse('payment-receipt', args=[self.november.public_id])).status_code, 400)
        self.pay(self.november, '2026-11-19')
        self.assertEqual([d.code for d in self.receipts(self.november)], ['C-000001', 'C-000002', 'C-000003'])
        self.assertNotEqual(render(first), render(second))

    def test_a_payment_from_before_the_receipts_gets_one_when_asked(self):
        Payment.objects.filter(pk=self.october.pk).update(payment_date=date(2026, 10, 5), payment_method='Efectivo')
        url = reverse('payment-receipt', args=[self.october.public_id])
        self.assertEqual(self.client.get(url).content, self.client.get(url).content)
        self.assertEqual(len(self.receipts(self.october)), 1)

    def test_an_assigned_broker_only_gets_the_receipts_of_his_properties(self):
        self.pay(self.november, '2026-11-18')
        self.org.property_access = PropertyAccess.ASSIGNED
        self.org.save()
        agent = make_member(self.org, 'doc-corredor', role='USER')
        url = reverse('payment-receipt', args=[self.november.public_id])
        self.assertEqual(self.as_(agent).get(url).status_code, 404)
        self.assertEqual(self.as_(agent).get(reverse('document-list')).status_code, 403)
        self.property.agent = agent
        self.property.save()
        self.assertEqual(self.as_(agent).get(url).status_code, 200)


@tag('integration', 'RF08', 'RF11')
class ImmutableDocumentTests(DocumentsCase):
    def test_the_app_cannot_change_or_delete_them(self):
        self.pay(self.november, '2026-11-18')
        receipt, = self.receipts(self.november)
        receipt.total = 1
        for attempt in (receipt.save, receipt.delete, IssuedDocument.objects.all().delete,
                        lambda: IssuedDocument.objects.update(total=1)):
            with self.assertRaises(PermissionError):
                attempt()
        url = reverse('document-detail', args=[receipt.public_id])
        for method in ('put', 'patch', 'delete'):
            self.assertEqual(getattr(self.client, method)(url, {}, format='json').status_code, 405)

    def test_the_database_does_not_let_the_app_role_do_it_either(self):
        for model in AppendOnlyModel.__subclasses__():
            with self.subTest(model=model.__name__):
                self.assertEqual(privileges(model._meta.db_table), {'SELECT', 'INSERT'})
        self.pay(self.november, '2026-11-18')
        from django.db import connection

        with organization_context(self.org), app_role():
            with self.assertRaisesMessage(ProgrammingError, 'permission denied'), transaction.atomic(), \
                    connection.cursor() as cursor:
                cursor.execute('UPDATE documents_issueddocument SET total = 1')

    def test_the_content_travels_encrypted_and_a_tampered_one_is_flagged(self):
        self.pay(self.november, '2026-11-18')
        receipt, = self.receipts(self.november)
        from django.db import connection

        with connection.cursor() as cursor:
            cursor.execute('SELECT content FROM documents_issueddocument WHERE id = %s', [receipt.pk])
            self.assertNotIn('Soto', cursor.fetchone()[0])
        url = reverse('document-detail', args=[receipt.public_id])
        self.assertTrue(self.client.get(url).data['intact'])
        with connection.cursor() as cursor:  # el dueño de la base sí podría: la huella lo delata
            cursor.execute('UPDATE documents_issueddocument SET content_hash = %s', ['0' * 64])
        self.assertFalse(self.client.get(url).data['intact'])


@tag('integration', 'RF08')
class SettlementTests(DocumentsCase):
    def preview(self, month):
        return self.client.get(reverse('document-preview'), {'landlord': str(self.landlord.public_id), 'month': month})

    def test_a_month_is_collected_rents_and_fees_minus_commission_and_expenses(self):
        self.pay(self.november, '2026-11-18')
        preview = self.preview('2026-11').data
        self.assertEqual(preview['totals'], {'rent': 500_000, 'late_fees': 20_000, 'commission': 40_000,
                                             'expenses': 35_000})
        self.assertEqual((preview['total'], preview['blocked']), (445_000, None))
        self.assertEqual(preview['account']['last_digits'], '123')
        response = self.settle('2026-11')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual((response.data['code'], response.data['total'], response.data['month']),
                         ('L-000001', 445_000, '2026-11'))
        pdf = self.client.get(reverse('document-pdf', args=[response.data['id']]))
        self.assertTrue(pdf.content.startswith(b'%PDF'))
        listed = self.client.get(reverse('document-list'), {'kind': 'settlement', 'landlord': str(self.landlord.public_id)})
        self.assertEqual(listed.data['count'], 1)

    def test_a_settled_month_is_not_settled_twice_and_late_records_go_in_the_next_one(self):
        self.pay(self.november, '2026-11-05')
        self.settle('2026-11')
        self.assertIn('ya está liquidado (L-000001)', self.settle('2026-11').data['detail'])
        self.assertIn('ya está liquidado', self.preview('2026-11').data['blocked'])
        # Se registra tarde un gasto de noviembre: entra en diciembre.
        Expense.objects.create(property=self.property, description='Cerrajero', category='Otros', amount=15_000,
                               date=date(2026, 11, 28))
        self.pay(self.december, '2026-12-05')
        december = self.preview('2026-12').data
        self.assertEqual((december['totals']['rent'], december['totals']['expenses']), (500_000, 15_000))
        self.assertEqual(self.settle('2026-12').data['total'], 445_000)

    def test_what_was_settled_does_not_change_until_it_is_voided(self):
        self.pay(self.november, '2026-11-05')
        settlement = self.settle('2026-11').data
        expense = reverse('expense-detail', args=[self.expense.public_id])
        attempts = (self.annul(self.november), self.pay(self.november, '2026-11-06'),
                    self.client.patch(expense, {'amount': 1}, format='json'), self.client.delete(expense))
        for response in attempts:
            self.assertEqual(response.status_code, 400)
            self.assertIn('L-000001 de noviembre de 2026', str(response.data['detail']))
        void = reverse('document-void', args=[settlement['id']])
        self.assertEqual(self.client.post(void, {}, format='json').status_code, 400)  # sin motivo no
        voided = self.client.post(void, {'reason': 'Faltó un gasto'}, format='json')
        self.assertEqual((voided.data['void']['reason'], voided.data['void']['by']), ('Faltó un gasto', 'Carla Fuentes'))
        self.assertEqual(self.client.post(void, {'reason': 'Otra vez'}, format='json').status_code, 400)
        self.assertEqual(self.client.delete(expense).status_code, 204)
        self.assertEqual(self.settle('2026-11').data['code'], 'L-000002')

    def test_what_cannot_be_settled(self):
        self.assertIn('No hay pagos ni gastos', self.settle('2026-10').data['detail'])
        self.assertIn('que no empieza', self.settle('2027-01').data['detail'])
        for body in ({'landlord': str(self.portfolio['tenant'].public_id), 'month': '2026-11'},
                     {'landlord': str(self.landlord.public_id), 'month': '2026-13'}, {}):
            with self.subTest(body=body):
                self.assertEqual(self.client.post(reverse('document-list'), body, format='json').status_code, 400)

    def test_a_month_of_only_expenses_is_a_balance_against_the_landlord(self):
        self.assertEqual(self.settle('2026-11').data['total'], -35_000)
        self.assertTrue(render(IssuedDocument.objects.get()).startswith(b'%PDF'))

    def test_only_read_for_guests_and_receipts_are_voided_with_their_payment(self):
        self.pay(self.november, '2026-11-05')
        guest = make_member(self.org, 'doc-invitado', role='GUEST')
        self.assertEqual(self.settle('2026-11', self.as_(guest)).status_code, 403)
        self.assertEqual(self.as_(guest).get(reverse('document-list')).status_code, 200)
        receipt, = self.receipts(self.november)
        response = self.client.post(reverse('document-void', args=[receipt.public_id]), {'reason': 'x'}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertFalse(DocumentVoid.objects.exists())

    def test_commission_rounds_half_up(self):
        self.assertEqual([commission(100_050, p) for p in (None, 0, Decimal('1'), Decimal('10'))], [0, 0, 1001, 10_005])


@tag('integration', 'RF11')
class RentalHistoryTests(DocumentsCase):
    def test_what_happened_when_and_by_whom(self):
        self.rental.refresh_from_db()
        url = reverse('rental-history', args=[self.rental.public_id])
        # Con un token de verdad: el usuario del historial lo pone el middleware.
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {AccessToken.for_user(self.titular)}')
        rental = reverse('rental-detail', args=[self.rental.public_id])
        steps = (lambda: self.pay(self.november, '2026-11-18'),
                 lambda: self.annul(self.november),
                 lambda: self.pay(self.november, '2026-11-18', charge_late_fee=False),
                 lambda: self.client.patch(rental, {'active': False}, format='json'),
                 lambda: self.client.patch(rental, {'active': True}, format='json'))
        for minute, step in enumerate(steps, start=1):
            with mock.patch('django.utils.timezone.now', return_value=NOW + timedelta(minutes=minute)):
                self.assertEqual(step().status_code, 200)
        events = self.client.get(url).data
        self.assertEqual([e['type'] for e in events][:5], ['reactivated', 'ended', 'paid', 'annulled', 'paid'])
        self.assertEqual({e['user'] for e in events[:5]}, {'Carla Fuentes'})
        self.assertEqual(events[4]['title'], 'Se registró el pago de la cuota del 5 de noviembre de 2026')
        self.assertIn('$520.000 el 18 de noviembre de 2026, Transferencia, incluye $20.000 de multa', events[4]['detail'])
        self.assertIn('multa de $20.000 no cobrada', events[2]['detail'])
        self.assertIn('Se creó el contrato', [e['title'] for e in events])
