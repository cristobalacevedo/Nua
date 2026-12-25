"""Pruebas unitarias de la conciliación (RF07): lectura de cartolas, código de pago y reglas de coincidencia."""
import io
import uuid
from dataclasses import replace
from datetime import date, datetime
from types import SimpleNamespace

from django.test import SimpleTestCase, tag
from openpyxl import Workbook

from . import matching
from .codes import code_key, find_codes, payment_code
from .matching import AMOUNT, CODE, RUT, Contract, Installment, Movement, add_business_days, match_all
from .parsing import (
    MAX_FILE_BYTES, StatementError, check_upload, find_rut, map_columns, normalize_header, parse_amount, parse_date,
    parse_rows, parse_statement,
)

TODAY = date(2026, 12, 10)


def xlsx(rows):
    workbook = Workbook()
    sheet = workbook.active
    for row in rows:
        sheet.append(row)
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


@tag('unit', 'RF07')
class ParseValueTests(SimpleTestCase):
    def test_amounts_in_chilean_and_plain_formats(self):
        cases = {
            '$ 1.234.567': 1_234_567, '1234567': 1_234_567, '1.234.567,00': 1_234_567, '500.000': 500_000,
            '-50.000': -50_000, '(50.000)': -50_000, '50.000-': -50_000, 'CLP 450,000': 450_000,
            '1,234,567.00': 1_234_567, '12,5': 13, 500000.0: 500_000, 450_000: 450_000, '': None, None: None,
            '  ': None, '$': None,
        }
        for raw, expected in cases.items():
            with self.subTest(raw=raw):
                self.assertEqual(parse_amount(raw), expected)

    def test_unreadable_amounts(self):
        for raw in ('abc', '1.2.3,4,5', '12.34.56'):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                parse_amount(raw)

    def test_dates_in_bank_formats(self):
        cases = {
            '05/01/2027': date(2027, 1, 5), '5-1-2027': date(2027, 1, 5), '05.01.27': date(2027, 1, 5),
            '2027-01-05': date(2027, 1, 5), '05/01/2027 10:22': date(2027, 1, 5), '2027-01-05T10:22:00': date(2027, 1, 5),
            datetime(2027, 1, 5, 9, 0): date(2027, 1, 5), date(2027, 1, 5): date(2027, 1, 5), '': None, None: None,
        }
        for raw, expected in cases.items():
            with self.subTest(raw=raw):
                self.assertEqual(parse_date(raw), expected)

    def test_unreadable_dates(self):
        for raw in ('ayer', '32/01/2027', '2027/13/01', 'Saldo'):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                parse_date(raw)

    def test_headers_are_recognized_without_accents_case_or_signs(self):
        self.assertEqual(normalize_header('N° Operación'), 'n operacion')
        self.assertEqual(normalize_header('Monto ($)'), 'monto')
        mapping = map_columns(['Fecha', 'Descripción', 'N° Operación', 'Cargos ($)', 'Abonos ($)', 'Saldo',
                               'RUT Origen', 'Nombre Origen'])
        self.assertEqual(mapping, {'date': [0], 'description': [1, 7], 'reference': [2], 'debit': [3], 'credit': [4],
                                   'rut': [6]})
        # Un prefijo conocido también sirve ("Fecha valor" es una fecha); lo exacto gana ("Monto abono").
        self.assertEqual(map_columns(['Fecha valor', 'Monto abono']), {'date': [0], 'credit': [1]})

    def test_rut_found_in_the_description(self):
        self.assertEqual(find_rut('TEF DE 12.345.678-5 JUAN SOTO'), '12.345.678-5')
        self.assertEqual(find_rut('TRANSF 12345678-5'), '12.345.678-5')
        self.assertEqual(find_rut('TRANSF 12345678-9 (dígito malo)'), '')
        self.assertEqual(find_rut('Sin RUT'), '')


@tag('unit', 'RF07')
class PaymentCodeTests(SimpleTestCase):
    def test_code_derives_from_the_public_id(self):
        rental = SimpleNamespace(public_id=uuid.UUID('3f9a1c2b-0000-4000-8000-000000000000'))
        self.assertEqual(code_key(rental), '3F9A1C2B')
        self.assertEqual(payment_code(rental), 'NUA-3F9A1C2B')

    def test_codes_with_or_without_prefix_as_a_whole_word(self):
        self.assertEqual(find_codes('arriendo nua-3f9a1c2b enero'), {'3F9A1C2B'})
        self.assertEqual(find_codes('NUA 3F9A1C2B'), {'3F9A1C2B'})
        self.assertEqual(find_codes('pago 3F9A1C2B'), {'3F9A1C2B'})
        self.assertEqual(find_codes('X3F9A1C2B y 3F9A1C2B9'), set())  # parte de algo más largo
        self.assertEqual(find_codes(None), set())


@tag('unit', 'RF07')
class ParseStatementTests(SimpleTestCase):
    def test_csv_with_preamble_credits_and_debits_in_columns(self):
        data = (
            'Banco Uno;Cartola histórica\n'
            'Cuenta;12345678\n'
            '\n'
            'Fecha;Descripción;N° Operación;Cargos ($);Abonos ($);Saldo\n'
            '02/12/2026;TEF DE 12.345.678-5 Juan Soto;991;;500.000;1.500.000\n'
            '03/12/2026;PAGO PROVEEDOR;992;120.000;;1.380.000\n'
            '04/12/2026;TEF NUA-3F9A1C2B;993;;$ 450.000;1.830.000\n'
            ';Saldo final;;;;1.830.000\n'
            'xx/12/2026;Fila rota;994;;1.000;\n'
            '05/12/2026;Monto roto;995;;abc;\n'
            '31/12/2026;Futuro;996;;1.000;\n'
        ).encode('cp1252')
        statement = parse_statement('cartola.csv', data, TODAY)
        self.assertEqual(statement.debits, 1)
        self.assertEqual([(m.row, m.date, m.amount, m.rut, m.reference) for m in statement.movements], [
            (5, date(2026, 12, 2), 500_000, '12.345.678-5', '991'),
            (7, date(2026, 12, 4), 450_000, '', '993'),
        ])
        self.assertEqual(statement.movements[1].description, 'TEF NUA-3F9A1C2B')
        self.assertEqual([row for row, _ in statement.errors], [9, 10, 11])
        self.assertIn('futura', statement.errors[2][1])

    def test_csv_with_signed_amount_comma_separator_and_rut_column(self):
        data = ('fecha,monto,rut,glosa\n'
                '2026-12-01,500000,12345678-5,Arriendo\n'
                '2026-12-02,-30000,,Comisión\n').encode('utf-8-sig')
        statement = parse_statement('transferencias.csv', data, TODAY)
        self.assertEqual(statement.debits, 1)
        self.assertEqual(statement.movements[0].rut, '12.345.678-5')

    def test_kind_column_marks_debits(self):
        rows = [['Fecha', 'Monto', 'Tipo'], ['01/12/2026', '500.000', 'Abono'], ['02/12/2026', '20.000', 'Cargo'],
                ['03/12/2026', '10.000', 'C'], ['04/12/2026', '0', 'Abono']]
        statement = parse_rows(rows, TODAY)
        self.assertEqual((len(statement.movements), statement.debits), (1, 2))

    def test_xlsx_first_sheet_with_native_dates_and_numbers(self):
        data = xlsx([['Cartola'], ['Fecha', 'Detalle', 'Abono', 'RUT'],
                     [datetime(2026, 12, 2), 'Transferencia', 500000, '12.345.678-5'],
                     [datetime(2026, 12, 3), 'Otra', None, None]])
        statement = parse_statement('cartola.xlsx', data, TODAY)
        self.assertEqual([(m.row, m.amount, m.rut) for m in statement.movements], [(3, 500_000, '12.345.678-5')])

    def test_whole_file_problems(self):
        cases = [
            ('cartola.jpg', b'\xff\xd8', 'debe ser un archivo .pdf, .xlsx o .csv'),
            ('cartola.xls', b'\xd0\xcf', '.xls antiguo'),
            ('vacia.csv', b'', 'vacío'),
            ('binario.csv', b'\x00\x01\x02', 'no es un .csv de texto'),
            ('falso.xlsx', b'Fecha;Monto', 'no es un .xlsx válido'),
            ('roto.xlsx', b'PK\x03\x04basura', 'no es un .xlsx válido'),
            ('sin.csv', b'Nombre;Valor\nx;1\n', 'encabezados'),
            ('cargos.csv', b'Fecha;Monto\n01/12/2026;-1000\n', 'solo cargos'),
            ('nada.csv', b'Fecha;Monto\n;Saldo\n', 'no trae movimientos'),
        ]
        for name, data, message in cases:
            with self.subTest(name), self.assertRaisesMessage(StatementError, message):
                parse_statement(name, data, TODAY)

    def test_size_limit(self):
        with self.assertRaisesMessage(StatementError, 'MB'):
            check_upload('grande.csv', MAX_FILE_BYTES + 1)
        check_upload('justa.csv', MAX_FILE_BYTES)

    def test_movement_limit(self):
        rows = [['Fecha', 'Monto']] + [['01/12/2026', '1000']] * (matching_limit() + 1)
        with self.assertRaisesMessage(StatementError, 'divídela'):
            parse_rows(rows, TODAY)


def matching_limit():
    from .parsing import MAX_MOVEMENTS
    return MAX_MOVEMENTS


def inst(key, rental, due, amount=500_000, rut='12.345.678-5', code='AAAAAAAA'):
    return Installment(key, rental, due, amount, rut, code)


@tag('unit', 'RF07')
class BusinessDaysTests(SimpleTestCase):
    def test_weekends_do_not_count(self):
        friday = date(2026, 12, 4)
        self.assertEqual(add_business_days(friday, 1), date(2026, 12, 7))
        self.assertEqual(add_business_days(friday, -3), date(2026, 12, 1))
        self.assertEqual(add_business_days(date(2026, 12, 5), 3), date(2026, 12, 9))  # desde un sábado
        self.assertEqual(add_business_days(friday, 0), friday)


@tag('unit', 'RF07')
class MatchingRulesTests(SimpleTestCase):
    def test_code_identifies_the_contract_and_the_oldest_installment_with_that_amount(self):
        installments = [inst(1, 'r1', date(2026, 11, 1)), inst(2, 'r1', date(2026, 12, 1)),
                        inst(3, 'r2', date(2026, 11, 1), code='BBBBBBBB', rut='9.876.543-3')]
        result = match_all([Movement('m', date(2026, 12, 2), 500_000, 'pago NUA-BBBBBBBB', '12.345.678-5')],
                           installments)
        # El código gana sobre el RUT (el RUT es de r1, el código de r2).
        self.assertEqual(result['m'], [matching.Option((3,), CODE, 500_000)])

    def test_rut_identifies_the_tenants_contracts(self):
        installments = [inst(1, 'r1', date(2026, 11, 1)), inst(2, 'r1', date(2026, 12, 1))]
        result = match_all([Movement('m', date(2026, 12, 20), 500_000, 'TEF', '12.345.678-5')], installments)
        self.assertEqual(result['m'], [matching.Option((1,), RUT, 500_000)])
        self.assertTrue(result['m'][0].identifying)

    def test_one_transfer_for_several_installments_of_the_same_contract(self):
        installments = [inst(1, 'r1', date(2026, 11, 1)), inst(2, 'r1', date(2026, 12, 1)),
                        inst(3, 'r1', date(2027, 1, 1))]
        result = match_all([Movement('m', date(2026, 12, 5), 1_000_000, '', '12.345.678-5')], installments)
        self.assertEqual(result['m'], [matching.Option((1, 2), RUT, 1_000_000)])

    def test_prorated_first_installment_offers_both_readings(self):
        installments = [inst(1, 'r1', date(2026, 11, 15), amount=250_000), inst(2, 'r1', date(2026, 12, 1),
                                                                              amount=250_000)]
        result = match_all([Movement('m', date(2026, 12, 2), 250_000, '', '12.345.678-5')], installments)
        self.assertEqual(result['m'], [matching.Option((1,), RUT, 250_000)])
        both = match_all([Movement('m', date(2026, 12, 2), 500_000, '', '12.345.678-5')], installments)
        self.assertEqual(both['m'], [matching.Option((1, 2), RUT, 500_000)])

    def test_prepayment_up_to_a_month_ahead(self):
        installments = [inst(1, 'r1', date(2027, 1, 1)), inst(2, 'r1', date(2027, 3, 1))]
        early = match_all([Movement('m', date(2026, 12, 10), 500_000, '', '12.345.678-5')], installments)
        self.assertEqual(early['m'], [matching.Option((1,), RUT, 500_000)])
        too_early = match_all([Movement('m', date(2026, 11, 1), 500_000, '', '12.345.678-5')], installments)
        self.assertEqual(too_early['m'], [])

    def test_identified_contract_without_that_amount_is_unmatched_not_guessed(self):
        installments = [inst(1, 'r1', date(2026, 12, 1)), inst(2, 'r2', date(2026, 12, 1), amount=300_000,
                                                               rut='9.876.543-3', code='BBBBBBBB')]
        result = match_all([Movement('m', date(2026, 12, 1), 300_000, '', '12.345.678-5')], installments)
        self.assertEqual(result['m'], [])  # el RUT es de r1: no se le ofrece la cuota de r2 por el monto

    def test_contract_identified_even_without_pending_installments(self):
        contracts = [Contract('r1', 'AAAAAAAA', '12.345.678-5'), Contract('r2', 'BBBBBBBB', '9.876.543-3')]
        installments = [inst(2, 'r2', date(2026, 12, 1), rut='9.876.543-3', code='BBBBBBBB')]
        result = match_all([Movement('m', date(2026, 12, 1), 500_000, '', '12.345.678-5')], installments, contracts)
        self.assertEqual(result['m'], [])

    def test_amount_heuristic_within_three_business_days(self):
        installments = [inst(1, 'r1', date(2026, 12, 1), rut='', code=''),     # martes
                        inst(2, 'r2', date(2026, 12, 4), rut='', code=''),     # viernes
                        inst(3, 'r3', date(2026, 12, 10), rut='', code=''),    # fuera de la ventana
                        inst(4, 'r4', date(2026, 12, 7), amount=400_000, rut='', code='')]
        # Un abono del lunes 7: la ventana va del miércoles 2 al jueves 10... salvo el martes 1.
        result = match_all([Movement('m', date(2026, 12, 7), 500_000)], installments)
        self.assertEqual(result['m'], [matching.Option((2,), AMOUNT, 500_000), matching.Option((3,), AMOUNT, 500_000)])
        self.assertFalse(result['m'][0].identifying)

    def test_without_rut_or_code_and_no_amount_is_unmatched(self):
        result = match_all([Movement('m', date(2026, 12, 7), 123_456)], [inst(1, 'r1', date(2026, 12, 7))])
        self.assertEqual(result['m'], [])

    def test_two_transfers_from_the_same_tenant_get_different_installments(self):
        installments = [inst(1, 'r1', date(2026, 11, 1)), inst(2, 'r1', date(2026, 12, 1))]
        result = match_all([Movement('b', date(2026, 12, 3), 500_000, '', '12.345.678-5'),
                            Movement('a', date(2026, 12, 2), 500_000, '', '12.345.678-5')], installments)
        self.assertEqual(result['a'][0].installments, (1,))
        self.assertEqual(result['b'][0].installments, (2,))

    def test_reserved_installment_is_not_offered_to_the_heuristic(self):
        installments = [inst(1, 'r1', date(2026, 12, 1))]
        result = match_all([Movement('a', date(2026, 12, 1), 500_000, '', '12.345.678-5'),
                            Movement('b', date(2026, 12, 2), 500_000)], installments)
        self.assertEqual(result['a'][0].installments, (1,))
        self.assertEqual(result['b'], [])

    def test_ambiguous_suggestions_do_not_reserve(self):
        installments = [inst(1, 'r1', date(2026, 12, 1), rut='', code=''), inst(2, 'r2', date(2026, 12, 2), rut='',
                                                                              code='')]
        result = match_all([Movement('a', date(2026, 12, 1), 500_000), Movement('b', date(2026, 12, 2), 500_000)],
                           installments)
        self.assertEqual(len(result['a']), 2)
        self.assertEqual(len(result['b']), 2)

    def test_a_tenant_with_two_contracts_is_ambiguous(self):
        installments = [inst(1, 'r1', date(2026, 12, 1)), inst(2, 'r2', date(2026, 12, 1), code='BBBBBBBB')]
        result = match_all([Movement('m', date(2026, 12, 1), 500_000, '', '12.345.678-5')], installments)
        self.assertEqual([o.installments for o in result['m']], [(1,), (2,)])


@tag('unit', 'RF07', 'RF08')
class LateFeeMatchingTests(SimpleTestCase):
    """Una cuota atrasada con multa pactada se puede pagar con o sin ella."""

    PAID = date(2026, 11, 20)

    def late(self, key, due, fee, rental='r1'):
        return replace(inst(key, rental, due), fees={self.PAID: fee})

    def options(self, amount, installments, **movement):
        return match_all([Movement('m', self.PAID, amount, **movement)], installments)['m']

    def test_the_transfer_matches_with_or_without_the_fee(self):
        installments = [self.late('c1', date(2026, 11, 5), 20_000)]
        for amount, with_fees in ((500_000, False), (520_000, True)):
            with self.subTest(amount):
                option, = self.options(amount, installments, rut='12.345.678-5')
                self.assertEqual((option.installments, option.with_fees, option.total), (('c1',), with_fees, amount))
        self.assertEqual(self.options(510_000, installments, rut='12.345.678-5'), [])

    def test_several_installments_with_their_fees(self):
        installments = [self.late('c1', date(2026, 10, 5), 50_000), self.late('c2', date(2026, 11, 5), 20_000)]
        option, = self.options(1_070_000, installments, rut='12.345.678-5')
        self.assertEqual((option.installments, option.with_fees), (('c1', 'c2'), True))

    def test_the_amount_heuristic_also_reads_the_fee(self):
        option, = self.options(502_500, [self.late('c1', date(2026, 11, 19), 2_500)])
        self.assertEqual((option.rule, option.with_fees), ('amount', True))
