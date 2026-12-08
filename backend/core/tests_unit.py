"""
Pruebas unitarias de core (sin base de datos): RUT, identificadores públicos, meses en español y
paginación (anexos/plan-pruebas-automatizadas.md, sección 4.1). El RUT se prueba con la tabla compartida
con el frontend (testdata/rut.json) y con propiedades generadas por hypothesis.
"""
import json
import uuid
from datetime import date
from pathlib import Path

from dateutil.relativedelta import relativedelta
from django.test import SimpleTestCase, tag
from hypothesis import given, settings, strategies as st

from core.dates import MONTHS_ES, month_bounds, month_name_es, month_short_es
from core.public_ids import parse_public_id
from core.utils import clean_rut, format_rut, validate_rut

TESTDATA = Path(__file__).resolve().parent.parent / 'testdata'
RUT_CASES = json.loads((TESTDATA / 'rut.json').read_text(encoding='utf-8'))


def check_digit(body: int) -> str:
    total, factor = 0, 2
    for digit in reversed(str(body)):
        total += int(digit) * factor
        factor = 2 if factor == 7 else factor + 1
    rest = 11 - total % 11
    return '0' if rest == 11 else 'K' if rest == 10 else str(rest)


bodies = st.integers(min_value=1_000_000, max_value=99_999_999)


@tag('unit', 'RF03')
class RutTableTests(SimpleTestCase):
    """Los mismos casos que src/utils/RUTValidator.shared.test.ts."""

    def test_valid_ruts_and_their_canonical_form(self):
        for case in RUT_CASES['valid']:
            with self.subTest(case['case']):
                self.assertTrue(validate_rut(case['input']), case['input'])
                self.assertEqual(format_rut(case['input']), case['canonical'])
                self.assertTrue(validate_rut(case['canonical']))

    def test_invalid_ruts(self):
        for case in RUT_CASES['invalid']:
            with self.subTest(case['case']):
                self.assertFalse(validate_rut(case['input']), case['input'])

    def test_non_strings_are_invalid(self):
        for value in (None, 12345678, ['12.345.678-5']):
            with self.subTest(value=value):
                self.assertFalse(validate_rut(value))
                self.assertEqual(clean_rut(value), '')


@tag('unit', 'RF03')
class RutPropertyTests(SimpleTestCase):
    @given(bodies)
    def test_every_body_with_its_check_digit_is_valid_in_any_format(self, body):
        dv = check_digit(body)
        canonical = f"{body:,}".replace(',', '.') + f"-{dv}"
        for written in (canonical, f"{body}-{dv}", f"{body}{dv}", f"{body}{dv.lower()}"):
            self.assertTrue(validate_rut(written), written)
            self.assertEqual(format_rut(written), canonical)

    @given(bodies, st.sampled_from('0123456789K'))
    def test_any_other_check_digit_is_invalid(self, body, dv):
        if dv != check_digit(body):
            self.assertFalse(validate_rut(f"{body}-{dv}"))

    @given(bodies, st.data())
    def test_changing_one_digit_of_the_body_invalidates_it(self, body, data):
        """El módulo 11 detecta cualquier cambio de un solo dígito."""
        digits = list(str(body))
        position = data.draw(st.integers(0, len(digits) - 1))
        new_digit = data.draw(st.sampled_from([d for d in '0123456789' if d != digits[position]]))
        if position == 0 and new_digit == '0' and len(digits) == 7:
            return  # quedaría un cuerpo de 6 dígitos: inválido por largo, no por el verificador
        digits[position] = new_digit
        self.assertFalse(validate_rut(f"{''.join(digits)}-{check_digit(body)}"))

    @given(st.text(max_size=20))
    @settings(max_examples=300)
    def test_cleaning_and_formatting_are_idempotent_and_never_fail(self, text):
        self.assertEqual(clean_rut(clean_rut(text)), clean_rut(text))
        once = format_rut(text)
        self.assertEqual(format_rut(once), once)
        self.assertIsInstance(validate_rut(text), bool)


@tag('unit', 'RF02')
class PublicIdParsingTests(SimpleTestCase):
    def test_accepts_uuids_as_objects_or_text(self):
        value = uuid.uuid4()
        self.assertEqual(parse_public_id(value), value)
        self.assertEqual(parse_public_id(str(value)), value)
        self.assertEqual(parse_public_id(f"  {value}  "), value)
        self.assertEqual(parse_public_id(str(value).upper()), value)
        self.assertEqual(parse_public_id(value.hex), value)

    def test_anything_else_is_none(self):
        for value in (None, 12, '12', '', 'no-es-un-uuid', 12.5, ['x'], f"{uuid.uuid4()}x"):
            with self.subTest(value=value):
                self.assertIsNone(parse_public_id(value))


@tag('unit')
class SpanishMonthTests(SimpleTestCase):
    def test_twelve_months_in_order_with_short_forms(self):
        self.assertEqual(len(MONTHS_ES), 12)
        self.assertEqual(month_name_es(1), 'enero')
        self.assertEqual(month_name_es(12, capitalize=True), 'Diciembre')
        for number in range(1, 13):
            with self.subTest(number=number):
                self.assertEqual(month_short_es(number), month_name_es(number, capitalize=True)[:3])

    @given(st.dates(min_value=date(1990, 1, 1), max_value=date(2100, 12, 31)))
    def test_month_bounds_are_a_half_open_month(self, day):
        start, next_start = month_bounds(day)
        self.assertEqual(start.day, 1)
        self.assertEqual(next_start.day, 1)
        self.assertTrue(start <= day < next_start)
        self.assertEqual(next_start, start + relativedelta(months=1))
