"""
Pruebas unitarias del calendario de cuotas y del estado de los contratos (anexos/plan-pruebas-automatizadas.md,
sección 4.1). El calendario se prueba con la tabla compartida con el frontend (testdata/cuotas.json) y con
propiedades generadas por hypothesis; el estado, en sus bordes y contra el filtro SQL que lo replica.
"""
import json
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

from dateutil.relativedelta import relativedelta
from django.test import SimpleTestCase, tag
from hypothesis import given, settings, strategies as st
from hypothesis.extra.django import TestCase as HypothesisTestCase

from properties.installments import build_installments
from properties.late_fees import clause_text, late_fee
from properties.uf_canon import pricing_day, to_clp
from properties.models import ENDING_WINDOW_DAYS, Rental, RentalStatus

TESTDATA = Path(__file__).resolve().parent.parent / 'testdata'
CUOTAS = json.loads((TESTDATA / 'cuotas.json').read_text(encoding='utf-8'))
UF = json.loads((TESTDATA / 'uf.json').read_text(encoding='utf-8'))
MULTAS = json.loads((TESTDATA / 'multas.json').read_text(encoding='utf-8'))

starts = st.dates(min_value=date(2000, 1, 1), max_value=date(2090, 12, 31))
months = st.integers(min_value=1, max_value=120)
prices = st.integers(min_value=1, max_value=50_000_000)


@tag('unit', 'RF05')
class InstallmentTableTests(SimpleTestCase):
    """Los mismos casos que la vista previa de NewRentalPanel.test.ts."""

    def test_shared_cases(self):
        for case in CUOTAS['cases']:
            with self.subTest(case['case']):
                rows = build_installments(date.fromisoformat(case['start']), case['months'], case['price'],
                                          case['prorated'], case['proratedAmount'])
                self.assertEqual([[d.isoformat(), a] for d, a in rows], case['expected'])

    def test_without_saying_otherwise_the_first_installment_is_not_prorated(self):
        rows = build_installments(date(2026, 3, 15), 3, 500000, prorated_amount=123000)
        self.assertEqual([amount for _, amount in rows], [500000, 500000, 500000])


@tag('unit', 'RF05', 'RF06')
class UFAmountTests(SimpleTestCase):
    """Canon en UF: los pesos de una cuota y qué UF le corresponde."""

    def test_shared_cases(self):
        for case in UF['cases']:
            with self.subTest(case['case']):
                self.assertEqual(to_clp(case['uf'], case['value']), case['clp'])

    @given(st.decimals('0.01', '9999.99', places=2), st.decimals('20000', '90000', places=2))
    def test_the_rounding_never_moves_more_than_half_a_peso(self, amount, value):
        self.assertLessEqual(abs(to_clp(amount, value) - amount * value), Decimal('0.5'))

    def test_the_due_date_sets_the_uf_unless_it_is_paid_before(self):
        due, today = date(2026, 12, 5), date(2026, 12, 20)
        self.assertEqual(pricing_day(due, None, today), due)                       # vencida sin pagar
        self.assertEqual(pricing_day(due, date(2026, 12, 18), today), due)         # pagada con atraso
        self.assertEqual(pricing_day(due, due, today), due)                        # el mismo día
        self.assertEqual(pricing_day(due, date(2026, 12, 2), today), date(2026, 12, 2))  # adelantada
        self.assertEqual(pricing_day(date(2027, 1, 5), None, today), today)        # por vencer: estimación

    def test_the_schedule_is_the_same_in_uf(self):
        rows = build_installments(date(2026, 1, 31), 3, Decimal('20.00'), True, Decimal('0.65'))
        self.assertEqual(rows, [(date(2026, 1, 31), Decimal('0.65')), (date(2026, 2, 28), Decimal('20.00')),
                                (date(2026, 3, 31), Decimal('20.00'))])


@tag('unit', 'RF05')
class InstallmentPropertyTests(SimpleTestCase):
    @given(starts, months, prices)
    def test_one_installment_per_month_on_the_same_day_or_the_last_of_the_month(self, start, n, price):
        rows = build_installments(start, n, price)
        self.assertEqual(len(rows), n)
        for i, (due, amount) in enumerate(rows):
            self.assertEqual(due, start + relativedelta(months=i))
            self.assertEqual(amount, price)
            self.assertEqual(due.day, min(start.day, (due.replace(day=1) + relativedelta(months=1, days=-1)).day))
        dues = [due for due, _ in rows]
        self.assertEqual(dues, sorted(set(dues)), 'vencimientos estrictamente crecientes')

    @given(starts, months, prices, st.data())
    def test_only_the_first_installment_is_prorated(self, start, n, price, data):
        prorated = data.draw(st.integers(min_value=1, max_value=price))
        rows = build_installments(start, n, price, True, prorated)
        self.assertEqual(rows[0][1], prorated)
        self.assertTrue(all(amount == price for _, amount in rows[1:]))
        self.assertEqual(sum(a for _, a in rows), price * n - (price - prorated))

    @given(starts, months, prices, st.integers(min_value=1, max_value=10_000_000))
    def test_a_prorated_amount_without_proration_is_ignored(self, start, n, price, prorated):
        self.assertEqual(build_installments(start, n, price, False, prorated), build_installments(start, n, price))

    @given(starts, months)
    def test_the_last_installment_falls_before_the_end_of_the_contract(self, start, n):
        """La última cuota vence un mes antes del término (Rental.end_date = inicio + duración)."""
        last_due = build_installments(start, n, 1)[-1][0]
        end_date = start + relativedelta(months=n)
        self.assertLess(last_due, end_date)
        self.assertEqual(last_due, start + relativedelta(months=n - 1))


def rental(active=True, start=date(2026, 1, 1), months_=12):
    return Rental(active=active, start_date=start, duration_months=months_,
                  end_date=start + relativedelta(months=months_))


@tag('unit', 'RF05')
class RentalStatusEdgeTests(SimpleTestCase):
    def test_borders_of_each_status(self):
        r = rental(start=date(2026, 1, 1), months_=12)  # termina el 2027-01-01
        window = timedelta(days=ENDING_WINDOW_DAYS)
        cases = [
            (date(2025, 12, 31), RentalStatus.UPCOMING, 'el día antes del inicio'),
            (date(2026, 1, 1), RentalStatus.CURRENT, 'el día del inicio'),
            (r.end_date - window - timedelta(days=1), RentalStatus.CURRENT, 'faltan 31 días'),
            (r.end_date - window, RentalStatus.ENDING, 'faltan exactamente 30 días'),
            (r.end_date, RentalStatus.ENDING, 'el día del término'),
            (r.end_date + timedelta(days=200), RentalStatus.ENDING, 'pasó el término y sigue activo'),
        ]
        for today, expected, name in cases:
            with self.subTest(name):
                self.assertEqual(r.status_on(today), expected)

    def test_an_inactive_rental_is_ended_whatever_the_date(self):
        r = rental(active=False)
        for today in (date(2025, 1, 1), date(2026, 6, 1), date(2030, 1, 1)):
            self.assertEqual(r.status_on(today), RentalStatus.ENDED)

    def test_a_one_month_contract_is_ending_only_if_the_month_has_30_days_or_less(self):
        # Febrero (28 días) queda dentro de la ventana de 30 días desde el primer día; marzo (31), no.
        self.assertEqual(rental(start=date(2026, 2, 1), months_=1).status_on(date(2026, 2, 1)), RentalStatus.ENDING)
        self.assertEqual(rental(start=date(2026, 3, 1), months_=1).status_on(date(2026, 3, 1)), RentalStatus.CURRENT)


@tag('unit', 'RF05')
class RentalStatusMatchesTheQueryTests(HypothesisTestCase):
    """status_on (en Python) y with_status (en SQL) son la misma regla: cada contrato está en un solo estado."""

    @classmethod
    def setUpTestData(cls):
        from organizations.testing import default_organization, make_member
        from people.models import Person
        from properties.models import Property, PropertyType
        from core.models import Bank, BankAccountType
        from organizations.testing import default_town, rut_with_dv

        organization = default_organization()
        bank = Bank.objects.create(name='Banco')
        account_type = BankAccountType.objects.create(name='Corriente')
        person = lambda kind, n: Person.objects.create(  # noqa: E731
            organization=organization, type=kind, rut=rut_with_dv(n), name='P', surname='Q', email='p@q.cl',
            phone='1', bank=bank, bank_account_type=account_type, account_num='1')
        landlord = person('landlord', 12000001)
        cls.tenant = person('tenant', 12000002)
        cls.property = Property.objects.create(
            organization=organization, landlord=landlord, property_type=PropertyType.objects.create(name='Casa'),
            town=default_town(), street_name='Calle', num1='1', size=50, price_clp=1)
        make_member(organization, 'estado', role='MASTER')

    @settings(max_examples=60)
    @given(starts, months, st.booleans(), st.integers(min_value=-4000, max_value=4000))
    def test_each_rental_is_in_exactly_the_status_that_status_on_says(self, start, n, active, offset):
        today = start + timedelta(days=offset)
        r = Rental.objects.create(property=self.property, tenant=self.tenant, price_clp=1, duration_months=n,
                                  start_date=start, active=active)
        expected = r.status_on(today)
        for status in RentalStatus:
            self.assertEqual(Rental.objects.with_status(status, today).filter(pk=r.pk).exists(), status == expected,
                             f'{status} con inicio {start}, {n} meses, activo={active}, hoy {today}')


@tag('unit', 'RF08')
class LateFeeTests(SimpleTestCase):
    """La multa por atraso (properties/late_fees.py), con los mismos casos que lateFees.test.ts."""

    def test_shared_cases(self):
        for case in MULTAS['cases']:
            with self.subTest(case['case']):
                self.assertEqual(late_fee(case['type'], case['value'], case['grace'], date.fromisoformat(case['due']),
                                          date.fromisoformat(case['paid']), case['amount']), case['fee'])

    @given(kind=st.sampled_from(['daily', 'fixed']), value=st.decimals('0.01', '5', places=2), grace=st.integers(0, 30),
           due=starts, late=st.integers(-40, 800), amount=prices)
    def test_never_negative_above_the_installment_nor_smaller_with_more_days(self, kind, value, grace, due, late, amount):
        fee, next_day = (late_fee(kind, value, grace, due, due + timedelta(days=late + n), amount) for n in (0, 1))
        self.assertTrue(0 <= fee <= next_day <= amount)
        self.assertEqual(late_fee(kind, value, grace, due, due + timedelta(days=grace), amount), 0)

    def test_the_clause_in_words(self):
        for kind, value, grace, text in (
                ('', None, 0, ''), ('daily', Decimal('0.50'), 0, '0,5 % del arriendo por día de atraso'),
                ('daily', Decimal('1.00'), 1, '1 % del arriendo por día de atraso, con 1 día de gracia'),
                ('fixed', Decimal('20000.00'), 5, '$20.000 por cuota atrasada, con 5 días de gracia')):
            with self.subTest(text):
                self.assertEqual(clause_text(Rental(late_fee_type=kind, late_fee_value=value, late_fee_grace_days=grace)),
                                 text)
