"""
Contratos con el canon en UF (RF05): cada cuota vale la UF de su vencimiento o, si se paga antes, la del día
del pago. Reglas en properties/uf_canon.py. La red siempre se simula: la UF de cada día está guardada o la
entrega un doble de las fuentes.
"""
import unittest
from datetime import date, timedelta
from decimal import Decimal
from io import StringIO
from unittest import mock

from django.core.cache import cache
from django.core.management import call_command
from django.db import IntegrityError, connection, transaction
from django.test import tag
from django.urls import reverse

from core.models import UFValue
from organizations.rls import app_role
from organizations.testing import default_organization

from .models import Payment, Rental
from .tests_portfolio import PortfolioBase, frozen

UF = {
    date(2026, 10, 5): '39000.00', date(2026, 11, 5): '39500.00', date(2026, 11, 18): '39800.00',
    date(2026, 11, 20): '40000.00', date(2026, 11, 21): '40010.00', date(2026, 12, 1): '40400.00',
    date(2026, 12, 5): '40500.00', date(2026, 12, 6): '40510.00',
}


@tag('integration', 'RF05', 'RF06')
class UFCanonCase(PortfolioBase):
    """Contrato de UF 20 por 4 meses que parte el 5 de octubre; "hoy" es el 20 de noviembre."""

    def setUp(self):
        super().setUp()
        for day, value in UF.items():
            UFValue.objects.create(date=day, value=Decimal(value))
        self.no_network('fetch_uf_series', return_value={})
        self.no_network('get_uf_value', return_value=None)
        self.landlord, self.tenant = self.person('Dueña', 'landlord'), self.person('Arrendataria', 'tenant')
        self.home = self.prop(self.landlord)

    def no_network(self, name, **kw):
        patch = mock.patch(f'core.uf_utils.{name}', **kw)
        started = patch.start()
        self.addCleanup(patch.stop)
        return started

    def create(self, day=(2026, 11, 20), **changes):
        data = {'property': str(self.home.public_id), 'tenant': str(self.tenant.public_id), 'is_uf': True,
                'price_uf': '20.00', 'duration_months': 4, 'start_date': '2026-10-05', **changes}
        with self.on(*day):
            return self.client.post(reverse('rental-list'), {k: v for k, v in data.items() if v is not None},
                                    format='json')

    @staticmethod
    def on(year, month, day):
        return frozen(year, month, day, 15, 0)

    def created(self, **kw):
        response = self.create(**kw)
        self.assertEqual(response.status_code, 201, response.data)
        return response.data

    def rows(self):
        return [(p.amount, p.uf_value, p.uf_date) for p in Payment.objects.order_by('due_date')]

    def pay(self, number, day, on):
        payment = Payment.objects.order_by('due_date')[number - 1]
        with self.on(*on):
            return self.client.patch(reverse('payment-detail', args=[payment.public_id]),
                                     {'payment_date': day, 'payment_method': 'Transferencia'}, format='json')


class CreateUFRentalTests(UFCanonCase):
    def test_due_installments_use_the_uf_of_their_due_date_and_the_rest_todays(self):
        data = self.created()
        self.assertEqual((data['is_uf'], data['price_uf'], data['price_clp']), (True, '20.00', 800_000))
        self.assertEqual(self.rows(), [
            (780_000, Decimal('39000.00'), date(2026, 10, 5)),
            (790_000, Decimal('39500.00'), date(2026, 11, 5)),
            (800_000, Decimal('40000.00'), date(2026, 11, 20)),
            (800_000, Decimal('40000.00'), date(2026, 11, 20)),
        ])
        self.assertEqual([(i['amount'], i['amount_uf'], i['estimated']) for i in data['schedule']],
                         [(780_000, '20.00', False), (790_000, '20.00', False),
                          (800_000, '20.00', True), (800_000, '20.00', True)])

    def test_the_first_installment_can_be_prorated_in_uf(self):
        self.created(is_prorated=True, prorated_uf='10.50')
        first = Payment.objects.order_by('due_date').first()
        self.assertEqual((first.amount_uf, first.amount), (Decimal('10.50'), 409_500))

    def test_the_currency_decides_which_fields_are_required(self):
        cases = {
            'en UF sin canon': (dict(price_uf=None), 'price_uf'),
            'en UF con canon cero': (dict(price_uf='0'), 'price_uf'),
            'en UF con el canon solo en pesos': (dict(price_uf=None, price_clp=800_000), 'price_uf'),
            'en pesos sin canon': (dict(is_uf=False), 'price_clp'),
            'prorrateo en pesos de un canon en UF': (dict(is_prorated=True, prorated_amount=1000), 'prorated_uf'),
            'prorrateo mayor que el canon': (dict(is_prorated=True, prorated_uf='20.01'), 'prorated_uf'),
            'más pesos de los que caben': (dict(price_uf='99999999.99'), 'price_uf'),
        }
        for name, (changes, field) in cases.items():
            with self.subTest(name):
                response = self.create(**changes)
                self.assertEqual(response.status_code, 400, response.data)
                self.assertIn(field, response.data)
        self.assertFalse(Rental.objects.exists())

    def test_the_fields_of_the_other_currency_are_ignored(self):
        data = self.created(price_clp=1, prorated_amount=5)
        self.assertEqual((data['price_clp'], data['prorated_amount']), (800_000, None))

    def test_a_contract_in_pesos_has_no_uf(self):
        self.created(is_uf=False, price_uf='20.00', price_clp=700_000)
        self.assertEqual(self.rows(), [(700_000, None, None)] * 4)
        self.assertIsNone(Rental.objects.get().price_uf)

    def test_missing_days_come_from_the_series_of_the_year_once(self):
        UFValue.objects.filter(date__lt=date(2026, 11, 20)).delete()
        series = {day: Decimal(value) for day, value in UF.items()}
        fetch = self.no_network('fetch_uf_series', return_value=series)
        self.created()
        fetch.assert_called_once_with(2026)
        self.assertEqual([amount for amount, *_ in self.rows()], [780_000, 790_000, 800_000, 800_000])
        self.assertEqual(UFValue.objects.count(), len(UF))  # la serie queda guardada

    def test_a_due_installment_without_its_uf_starts_as_an_estimate(self):
        data = self.created(start_date='2026-10-06')  # la UF del 6 de octubre no se pudo obtener
        first = data['schedule'][0]
        self.assertEqual((first['amount'], first['estimated']), (800_000, True))

    def test_without_any_uf_the_contract_is_not_created(self):
        UFValue.objects.all().delete()
        response = self.create()
        self.assertEqual(response.status_code, 400)
        self.assertIn('No pudimos obtener la UF del 20/11/2026', str(response.data['price_uf']))
        self.assertFalse(Rental.objects.exists())

    def test_the_terms_cannot_change_and_the_pesos_are_not_a_term(self):
        rental = self.created()
        url = reverse('rental-detail', args=[rental['id']])
        with self.on(2026, 11, 20):
            for change in ({'price_uf': '21.00'}, {'is_uf': False}, {'prorated_uf': '1.00'}):
                self.assertEqual(self.client.patch(url, change, format='json').status_code, 400, change)
            self.assertEqual(self.client.patch(url, {'price_clp': 1}, format='json').status_code, 200)
        self.assertEqual(Rental.objects.get().price_clp, 800_000)

    def test_the_database_rejects_half_defined_amounts(self):
        self.created()
        for change in (lambda: Rental.objects.update(price_uf=None), lambda: Rental.objects.update(is_uf=False),
                       lambda: Payment.objects.update(uf_date=None), lambda: Payment.objects.update(amount_uf=None)):
            with self.assertRaises(IntegrityError), transaction.atomic():
                change()


class DailyRefreshTests(UFCanonCase):
    def visit(self, *day):
        with self.on(*day), self.captureOnCommitCallbacks(execute=True):
            response = self.client.get(reverse('payment-list'))
        self.assertEqual(response.status_code, 200)
        return response.data['results']

    def test_the_first_request_of_the_day_updates_the_estimates(self):
        self.created()
        self.visit(2026, 11, 21)
        self.assertEqual([row[0] for row in self.rows()], [780_000, 790_000, 800_200, 800_200])
        self.assertEqual(Rental.objects.get().price_clp, 800_200)
        # El resto del día no vuelve a calcular.
        with mock.patch('properties.uf_canon._refresh') as refresh:
            self.visit(2026, 11, 21)
        refresh.assert_not_called()

    def test_the_amount_is_fixed_on_the_due_date_and_stays(self):
        self.created()
        third = Payment.objects.order_by('due_date')[2]
        self.visit(2026, 11, 21)
        self.assertEqual(third.history.count(), 1)  # la de creación: una estimación no deja versión
        self.visit(2026, 12, 6)  # venció ayer, el 5 de diciembre
        third.refresh_from_db()
        self.assertEqual((third.amount, third.uf_date, third.estimated), (810_000, date(2026, 12, 5), False))
        self.assertEqual(third.history.count(), 2)
        self.assertEqual(third.history.first().amount, 810_000)
        self.assertEqual(self.rows()[3], (810_200, Decimal('40510.00'), date(2026, 12, 6)))

    def test_without_the_uf_of_the_due_date_it_stays_estimated_and_is_retried(self):
        self.created()
        UFValue.objects.filter(date__gte=date(2026, 12, 5)).delete()
        with self.assertLogs('core.uf_utils', level='WARNING'):
            row = self.visit(2026, 12, 6)[2]
        self.assertEqual((row['amount'], row['estimated']), (808_000, True))  # con la última conocida
        UFValue.objects.create(date=date(2026, 12, 5), value=Decimal('40500.00'))
        cache.clear()  # pasan los 10 minutos del reintento
        with self.assertLogs('core.uf_utils', level='WARNING'):  # la UF de hoy sigue sin aparecer
            row = self.visit(2026, 12, 6)[2]
        self.assertEqual((row['amount'], row['estimated']), (810_000, False))

    def test_without_any_uf_the_amounts_stay_as_they_were(self):
        self.created()
        UFValue.objects.all().delete()
        self.visit(2026, 11, 21)
        self.assertEqual([row[0] for row in self.rows()], [780_000, 790_000, 800_000, 800_000])

    def test_a_failed_request_does_not_count_as_the_update_of_the_day(self):
        self.created()
        with self.on(2026, 11, 21):  # sin confirmar la transacción
            self.client.get(reverse('payment-list'))
        with mock.patch('properties.uf_canon._refresh', return_value=True) as refresh:
            self.visit(2026, 11, 21)
        refresh.assert_called_once()

    def test_finished_contracts_keep_their_amounts_until_reactivated(self):
        rental = self.created()
        url = reverse('rental-detail', args=[rental['id']])
        with self.on(2026, 11, 20):
            self.client.patch(url, {'active': False}, format='json')
        self.visit(2026, 11, 21)
        self.assertEqual(self.rows()[3][0], 800_000)
        self.assertEqual(Rental.objects.get().price_clp, 800_000)
        with self.on(2026, 11, 21):
            self.client.patch(url, {'active': True}, format='json')
        self.assertEqual(self.rows()[3][0], 800_200)

    def test_the_totals_add_both_kinds_of_contract(self):
        self.created()
        self.rent(self.prop(self.landlord), self.person('Otro', 'tenant'), date(2026, 11, 1), price=400_000)
        with self.on(2026, 11, 21):
            self.assertEqual(self.client.get(reverse('rental-summary')).data['active']['monthly'], 1_200_200)
            landlord = self.client.get(reverse('landlord-detail', args=[self.landlord.public_id])).data
            tenant = self.client.get(reverse('tenant-detail', args=[self.tenant.public_id])).data
            home = self.client.get(reverse('property-detail', args=[self.home.public_id])).data
            month = self.client.get(reverse('dashboard-stats-list')).data
        self.assertEqual(landlord['summary']['monthly_rent'], 1_200_200)
        self.assertEqual(tenant['summary']['active_rental']['price_uf'], '20.00')
        self.assertEqual(home['current_rental']['price_uf'], '20.00')
        self.assertEqual(month['receivables'][0]['amount'], 790_000)
        self.assertFalse(month['receivables'][0]['estimated'])

    @unittest.skipUnless(connection.vendor == 'postgresql', "El rol nua_app es de PostgreSQL")
    def test_the_daily_command_updates_every_organization_under_rls(self):
        self.created()
        with self.on(2026, 12, 6), app_role(), \
                mock.patch('core.management.commands.sync_uf.get_uf_value', return_value=40510.0):
            call_command('sync_uf', stdout=StringIO())
        self.assertEqual([row[0] for row in self.rows()], [780_000, 790_000, 810_000, 810_200])

    def test_an_organization_without_uf_contracts_does_not_ask_for_the_uf(self):
        from .uf_canon import refresh_uf_amounts

        quote = self.no_network('get_uf_quote')
        refresh_uf_amounts(default_organization().pk, date(2026, 11, 20))
        quote.assert_not_called()


class PayUFInstallmentTests(UFCanonCase):
    def test_paying_late_does_not_change_the_debt(self):
        self.created()
        response = self.pay(1, '2026-11-20', on=(2026, 11, 20))
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual((response.data['amount'], response.data['uf_date']), (780_000, '2026-10-05'))

    def test_paying_early_uses_the_uf_of_that_day(self):
        self.created()
        response = self.pay(3, '2026-11-18', on=(2026, 11, 20))
        self.assertEqual((response.data['amount'], response.data['uf_value'], response.data['uf_date'],
                          response.data['estimated']), (796_000, '39800.00', '2026-11-18', False))
        # Pagada: el paso de los días ya no la cambia.
        with self.on(2026, 12, 6):
            self.client.get(reverse('payment-list'))
        self.assertEqual(self.rows()[2][0], 796_000)

    def test_correcting_or_voiding_the_date_recalculates_it(self):
        self.created()
        self.pay(3, '2026-11-18', on=(2026, 11, 20))
        self.assertEqual(self.pay(3, '2026-11-20', on=(2026, 11, 20)).data['amount'], 800_000)
        voided = self.pay(3, None, on=(2026, 11, 21)).data
        self.assertEqual((voided['amount'], voided['estimated']), (800_200, True))

    def test_without_the_uf_of_that_day_the_payment_is_not_registered(self):
        self.created()
        response = self.pay(3, '2026-11-19', on=(2026, 11, 20))
        self.assertEqual(response.status_code, 400)
        self.assertIn('19/11/2026', str(response.data['payment_date']))
        self.assertIsNone(Payment.objects.order_by('due_date')[2].payment_date)

    def test_the_uf_of_the_installment_is_read_only(self):
        self.created()
        payment = Payment.objects.order_by('due_date').first()
        with self.on(2026, 11, 20):
            self.client.patch(reverse('payment-detail', args=[payment.public_id]),
                              {'amount_uf': '1.00', 'uf_value': '1.00', 'uf_date': '2026-01-01'}, format='json')
        self.assertEqual(self.rows()[0], (780_000, Decimal('39000.00'), date(2026, 10, 5)))


@tag('integration', 'RF06')
class UFOfADayTests(UFCanonCase):
    def get(self, day):
        with self.on(2026, 11, 20):
            return self.client.get(reverse('uf_value'), {'date': day})

    def test_the_uf_of_a_past_day(self):
        data = self.get('2026-11-18').data
        self.assertEqual((data['value'], data['value_date'], data['stale']), (39800.0, '2026-11-18', False))

    def test_an_unknown_day_has_no_value(self):
        self.assertIsNone(self.get('2026-11-19').data['value'])

    def test_future_or_invalid_days_are_rejected(self):
        for day in ('2026-11-21', '18/11/2026', 'ayer'):
            self.assertEqual(self.get(day).status_code, 400, day)

    def test_the_year_series_is_not_requested_again_after_a_failure(self):
        fetch = self.no_network('fetch_uf_series', return_value={})
        self.get('2026-11-19')
        self.get(str(date(2026, 11, 19) - timedelta(days=1)))
        self.get('2026-11-19')
        fetch.assert_called_once_with(2026)
