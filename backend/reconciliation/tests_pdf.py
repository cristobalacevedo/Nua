"""Pruebas unitarias de las cartolas en PDF (RF07): se dibujan PDF como los de los bancos y se vuelven a leer."""
import io
from datetime import date, timedelta
from unittest import mock

from django.test import SimpleTestCase, tag
from hypothesis import given, settings, strategies as st
from reportlab.lib.pagesizes import letter
from reportlab.lib.pdfencrypt import StandardEncryption
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

from core.utils import format_rut
from organizations.testing import rut_with_dv

from . import pdf
from .parsing import StatementError, map_columns, parse_statement

TODAY = date(2026, 12, 25)
TOP = letter[1] - 50


def draw(pages, encrypt=None, font='Helvetica', size=8):
    """Un PDF con textos en su posición. Cada página: [(x, línea, texto, alineación 'l', 'r' o 'c'), …]."""
    buffer = io.BytesIO()
    canvas = Canvas(buffer, pagesize=letter, encrypt=encrypt)
    for page in pages:
        canvas.setFont(font, size)
        for x, line, text, align in page:
            method = {'l': canvas.drawString, 'r': canvas.drawRightString, 'c': canvas.drawCentredString}[align]
            method(x, TOP - line * 12, text)
        canvas.showPage()
    canvas.save()
    return buffer.getvalue()


def clp(amount):
    return f'{amount:,}'.replace(',', '.')


# Como la cartola del Banco de Chile: encabezado en dos líneas, fechas sin año, montos a la derecha y el saldo solo
# en el último movimiento del día.
HEADER = [(30, 6, 'FECHA', 'l'), (30, 7, 'DIA/MES', 'l'), (150, 7, 'DETALLE DE TRANSACCION', 'c'), (235, 7, 'SUCURSAL', 'l'),
          (300, 7, 'N° DOCTO', 'l'), (415, 6, 'MONTO CHEQUES', 'r'), (415, 7, 'O CARGOS', 'r'),
          (505, 6, 'MONTO DEPOSITOS', 'r'), (505, 7, 'O ABONOS', 'r'), (585, 7, 'SALDO', 'r')]
PREAMBLE = [(40, 0, 'ESTADO DE CUENTA', 'l'), (40, 1, 'Sr(a). : ANDES PROPIEDADES SPA', 'l'),
            (300, 1, 'RUT : 76.543.210-3', 'l'), (40, 2, 'N° DE CUENTA : 00-123-45678-09', 'l'),
            (300, 2, 'CARTOLA N° : 12', 'l'), (40, 3, 'DESDE : 30/11/2026   HASTA : 24/12/2026', 'l')]


def bank_page(rows, first=9, header=HEADER, preamble=PREAMBLE):
    """rows: (fecha, glosa, sucursal, documento, cargo, abono, saldo)."""
    page = [*preamble, *header]
    for index, (day, text, office, number, debit, credit, balance) in enumerate(rows, start=first):
        for x, value, align in ((30, day, 'l'), (76, text, 'l'), (235, office, 'l'), (300, number, 'l'),
                                (415, debit, 'r'), (505, credit, 'r'), (585, balance, 'r')):
            if value:
                page.append((x, index, value, align))
    return page


def read(data):
    statement = parse_statement('cartola.pdf', data, TODAY)
    return [(m.date, m.amount, m.rut, m.reference, m.description) for m in statement.movements], statement


@tag('unit', 'RF07')
class BankLayoutTests(SimpleTestCase):
    def test_two_line_headers_dates_without_year_and_several_pages(self):
        first = bank_page([
            ('', 'SALDO INICIAL', '', '', '', '', '1.000.000'),
            ('30/11', 'TRASPASO DE:CAMILA ROJAS', 'INTERNET', '', '', '520.000', '1.520.000'),
            ('02/12', 'TRASPASO A:FERRETERIA', 'INTERNET', '', '45.000', '', ''),
            ('02/12', 'DEP.CHEQ.OTROS BANCOS', 'OF. SAN PABLO', '06545793', '', '500.000', '1.975.000'),
            # El saldo bajó a la segunda línea, junto con el resto de la glosa.
            ('03/12', 'TRASPASO DE:DIEGO SOTO', 'INTERNET', '', '', '645.269', ''),
            ('', '12.345.678-5 NUA-3F9A1C2B', '', '', '', '', '2.620.269'), ('', 'OFICINA', '', '', '', '', ''),
            ('', 'CENTRO', '', '', '', '', ''), ('', 'PIE DE PAGINA', '', '', '', '', ''),
        ])
        second = bank_page([('24/12', 'TRASPASO DE:ANA VIDAL', 'INTERNET', '', '', '310.500', '2.930.769'),
                            ('', 'SALDO FINAL', '', '', '', '', '2.930.769'),
                            ('', 'PARA MAS INFORMACION LLAMANOS', '', '', '', '', '')])
        movements, statement = read(draw([first, second]))
        self.assertEqual([m[:4] for m in movements], [
            (date(2026, 11, 30), 520_000, '', ''), (date(2026, 12, 2), 500_000, '', '06545793'),
            (date(2026, 12, 3), 645_269, '12.345.678-5', ''), (date(2026, 12, 24), 310_500, '', '')])
        self.assertEqual((statement.debits, statement.errors), (1, []))
        # La glosa conserva la sucursal y la línea de abajo, donde vienen el RUT y el código de pago.
        self.assertEqual(movements[2][4], 'TRASPASO DE:DIEGO SOTO 12.345.678-5 NUA-3F9A1C2B OFICINA CENTRO INTERNET')
        self.assertEqual(movements[3][4], 'TRASPASO DE:ANA VIDAL INTERNET')

    @tag('regression', 'DEF-34')
    def test_a_long_text_centered_in_its_cell_stays_with_its_own_movement(self):
        # La fecha y el monto van en el medio de la celda: la glosa empieza media línea más arriba.
        page = [cell for cell in bank_page([]) if cell[2] != 'SUCURSAL']
        for row, day, first, second, credit in ((10, '02/12', 'TRASPASO DE:ANA VIDAL', 'NUA-3F9A1C2B', '300.000'),
                                                (12, '03/12', 'TRASPASO DE:LUIS 12.345.678-', '5', '400.000'),
                                                (14, '04/12', 'TRASPASO DE:EVA PAZ', '9.876.543-3 ABRIL', '500.000')):
            page += [(30, row, day, 'l'), (505, row, credit, 'r'), (76, row - 0.5, first, 'l'), (76, row + 0.5, second, 'l')]
        movements, _ = read(draw([page]))
        self.assertEqual([(m[1], m[2], m[4]) for m in movements], [
            (300_000, '', 'TRASPASO DE:ANA VIDAL NUA-3F9A1C2B'), (400_000, '12.345.678-5', 'TRASPASO DE:LUIS 12.345.678-5'),
            (500_000, '9.876.543-3', 'TRASPASO DE:EVA PAZ 9.876.543-3 ABRIL')])

    def test_the_year_comes_from_the_period_even_across_new_year(self):
        rows = [('31/12', 'TRASPASO DE:ANA', '', '', '', '300.000', ''), ('02/01', 'TRASPASO DE:EVA', '', '', '', '400.000', '')]
        period = [(40, 3, 'Período del 01/12/2025 al 05/01/2026', 'l'), (300, 3, 'Emitida el 20/12/2026', 'l')]
        movements, _ = read(draw([bank_page(rows, preamble=period)]))
        self.assertEqual([m[0] for m in movements], [date(2025, 12, 31), date(2026, 1, 2)])
        # Sin período, el último año en que esa fecha ya pasó.
        movements, _ = read(draw([bank_page(rows, preamble=[])]))
        self.assertEqual([m[0] for m in movements], [date(2025, 12, 31), date(2026, 1, 2)])
        self.assertEqual(pdf._year_for(29, 2, TODAY), date(2024, 2, 29))
        self.assertIsNone(pdf._year_for(31, 2, TODAY))

    def test_monospaced_text_statement(self):
        lines = ['Fecha       Descripcion                  N Docto       Cargos      Abonos       Saldo',
                 '02/12/2026  TEF 12.345.678-5 JUAN SOTO   991                      500.000   1.500.000',
                 '03/12/2026  PAGO PROVEEDOR               992          120.000               1.380.000']
        movements, statement = read(draw([[(40, i, text, 'l') for i, text in enumerate(lines)]], font='Courier'))
        self.assertEqual(movements, [(date(2026, 12, 2), 500_000, '12.345.678-5', '991', 'TEF 12.345.678-5 JUAN SOTO')])
        self.assertEqual(statement.debits, 1)

    def test_list_of_received_transfers_with_a_single_amount(self):
        page = [(x, 0, text, 'l') for x, text in ((40, 'Fecha'), (120, 'Nombre origen'), (260, 'RUT origen'), (360, 'Monto'),
                                                  (440, 'Comentario'))]
        page += [(x, 2, text, 'l') for x, text in ((40, '05-12-2026'), (120, 'Camila Rojas'), (260, '12.345.678-5'),
                                                   (360, '$ 520.000'), (440, 'Arriendo NUA-3F9A1C2B'))]
        page += [(x, 3, text, 'l') for x, text in ((40, '06-12-2026'), (120, 'Banco'), (360, '$137'), (440, 'Intereses'))]
        movements, _ = read(draw([page]))
        self.assertEqual([m[:3] for m in movements], [(date(2026, 12, 5), 520_000, '12.345.678-5'),
                                                      (date(2026, 12, 6), 137, '')])
        self.assertIn('NUA-3F9A1C2B', movements[0][4])

    def test_a_charge_under_an_unknown_header_is_not_a_credit(self):
        header = [(x, 7, text, 'r') for x, text in ((415, 'Retiros'), (505, 'Abonos'), (585, 'Saldo'))]
        rows = [('02/12', 'GIRO CAJERO', '', '', '45.000', '', '955.000'), ('03/12', 'DE:ANA', '', '', '', '300.000', '1.255.000'),
                ('04/12', 'MUCHOS 1 2', '', '', '10.000', '20.000', '30.000')]
        page = bank_page(rows, header=[(30, 7, 'Fecha', 'l'), (76, 7, 'Detalle', 'l'), *header])
        page += [(x, 11, '7.000', 'r') for x in (250, 290, 330)]  # seis montos en una línea: no es una fila de la cartola
        movements, statement = read(draw([page]))
        self.assertEqual([m[1] for m in movements], [300_000])
        self.assertEqual(statement.errors, [(3, 'Monto ilegible.')])

    def test_unreadable_rows_are_reported_not_guessed(self):
        rows = [('02/12', 'TRASPASO DE:ANA', '', '', '', '300.000', ''), ('32/12', 'FECHA ROTA', '', '', '', '100.000', ''),
                ('26/12/2026', 'FUTURA', '', '', '', '100.000', ''), ('', 'SIN FECHA', '', '', '', '$ 200.000', ''),
                ('03/12', 'SIN MONTO', '', '', '', '', ''), ('04/12', 'SALDO DEL DIA', '', '', '', '', '900.000'),
                ('', 'TOTAL ABONOS', '', '', '', '400.000', '')]
        movements, statement = read(draw([bank_page(rows)]))
        self.assertEqual(len(movements), 1)
        self.assertEqual([message for _, message in statement.errors],
                         ['Fecha ilegible: "32/12".', 'La fecha 26-12-2026 es futura.', 'Fecha ilegible: "sin fecha".',
                          'Monto ilegible.'])


@tag('unit', 'RF07')
class CreditOrDebitTests(SimpleTestCase):
    """Un cargo leído como abono sugeriría un pago que no existe."""

    # Encabezados a la izquierda de la columna y montos a la derecha: por la posición, un cargo parece un abono.
    MISLEADING = [(40, 7, 'Fecha', 'l'), (90, 7, 'Descripción', 'l'), (300, 7, 'Cargos', 'l'), (380, 7, 'Abonos', 'l'),
                  (460, 7, 'Saldo', 'l')]

    def page(self, rows, balance=True):
        page = [cell for cell in self.MISLEADING if balance or cell[2] != 'Saldo']
        for index, (day, text, debit, credit, after) in enumerate(rows, start=9):
            for x, value, align in ((40, day, 'l'), (90, text, 'l'), (378, debit, 'r'), (458, credit, 'r'),
                                    (538, after if balance else '', 'r')):
                if value:
                    page.append((x, index, value, align))
        return page

    ROWS = [('01/12/2026', 'Abono Ana', '', '300.000', '1.300.000'), ('02/12/2026', 'Cargo luz', '45.000', '', '1.255.000'),
            ('03/12/2026', 'Abono Eva', '', '400.000', '1.655.000'), ('04/12/2026', 'Cargo agua', '30.000', '', '1.625.000')]

    def test_the_balance_decides_when_the_position_misleads(self):
        for rows in (self.ROWS, self.ROWS[::-1]):  # de la más antigua a la más nueva y al revés
            with self.subTest(first=rows[0][0]):
                opening = [(90, 8, 'Saldo anterior', 'l'), (538, 8, '1.000.000', 'r')] if rows is self.ROWS else []
                movements, statement = read(draw([self.page(rows) + opening]))
                self.assertEqual(sorted(m[1] for m in movements), [300_000, 400_000])
                self.assertEqual((statement.debits, statement.errors), (2, []))

    def test_without_a_balance_a_doubtful_amount_is_reported(self):
        header = [(40, 7, 'Fecha', 'l'), (300, 7, 'Cargos', 'l'), (380, 7, 'Abonos', 'l')]
        rows = [(40, 9, '01/12/2026', 'l'), (380, 9, '300.000', 'l'), (40, 10, '02/12/2026', 'l'), (354, 10, '45.000', 'c')]
        movements, statement = read(draw([header + rows]))
        self.assertEqual([m[1] for m in movements], [300_000])
        self.assertEqual(statement.errors, [(2, 'Monto ilegible.')])  # el segundo movimiento

    def test_a_balance_that_never_fits_is_ignored(self):
        rows = [(day, text, debit, credit, '999') for day, text, debit, credit, _ in self.ROWS[:1] * 3]
        self.assertEqual(len(read(draw([self.page(rows)]))[0]), 3)

    def test_one_day_from_newest_to_oldest_with_equal_amounts(self):
        rows = [('05/12/2026', f'Abono {n}', '', '100.000', clp(1_000_000 + 100_000 * n)) for n in (3, 2, 1)]
        movements, statement = read(draw([self.page(rows)]))
        self.assertEqual((len(movements), statement.debits), (3, 0))

    @settings(max_examples=25)
    @given(amounts=st.lists(st.integers(1_000, 9_999_999).flatmap(lambda n: st.sampled_from([n, -n])), min_size=1, max_size=25),
           newest_first=st.booleans(), daily_balance=st.booleans())
    def test_every_credit_is_recovered_exactly(self, amounts, newest_first, daily_balance):
        balance, rows, expected = 50_000_000, [], []
        for index, amount in enumerate(amounts):
            day, rut = date(2026, 11, 28) + timedelta(days=index // 2), format_rut(rut_with_dv(10_000_000 + index))
            balance += amount
            last = index + 1 == len(amounts) or index % 2 == 1
            rows.append((f'{day:%d/%m}', f'TEF {rut}', 'INTERNET', str(1000 + index), clp(-amount) if amount < 0 else '',
                         clp(amount) if amount > 0 else '', clp(balance) if last or not daily_balance else ''))
            if amount > 0:
                expected.append((day, amount, rut, str(1000 + index)))
        if newest_first and not daily_balance:
            rows.reverse()
        data = draw([bank_page(rows[:15]), *([bank_page(rows[15:])] if rows[15:] else [])])
        if not expected:
            with self.assertRaisesMessage(StatementError, 'solo cargos'):
                read(data)
            return
        movements, statement = read(data)
        self.assertEqual(sorted(m[:4] for m in movements), sorted(expected))
        self.assertEqual((statement.debits, statement.errors), (len(amounts) - len(expected), []))


@tag('unit', 'RF07')
class PdfFileTests(SimpleTestCase):
    def assertRejected(self, data, message):
        with self.assertRaisesMessage(StatementError, message):
            parse_statement('cartola.pdf', data, TODAY)

    def test_files_that_cannot_be_read_say_why(self):
        from PIL import Image

        good = bank_page([('02/12', 'TRASPASO DE:ANA', '', '', '', '300.000', '')])
        self.assertRejected(b'Fecha;Monto', 'no es un .pdf válido')
        self.assertRejected(b'%PDF-1.4 basura', 'puede estar dañado')
        self.assertRejected(draw([good], encrypt=StandardEncryption('123456785')), 'tiene clave')
        self.assertRejected(draw([[]]), 'es una imagen o un documento escaneado')
        buffer = io.BytesIO()
        canvas = Canvas(buffer)
        canvas.drawImage(ImageReader(Image.new('RGB', (200, 200), 'white')), 0, 0)
        canvas.save()
        self.assertRejected(buffer.getvalue(), 'es una imagen o un documento escaneado')
        self.assertRejected(draw([[(40, 0, 'Contrato de arriendo', 'l')]]), 'No se encontraron los encabezados')
        self.assertRejected(draw([HEADER]), 'no trae movimientos')
        with mock.patch.object(pdf, 'MAX_PAGES', 1):
            self.assertRejected(draw([good, good]), 'más de 1 páginas')

    def test_two_money_headers_stuck_together_are_not_one_column(self):
        stuck = [(40, 0, 'Fecha', 'l'), (200, 0, 'Monto cargos o abonos', 'l'), (40, 1, '02/12/2026', 'l'), (200, 1, '45.000', 'l')]
        self.assertRejected(draw([stuck]), 'No se encontraron los encabezados')

    def test_a_table_with_too_many_columns_is_not_a_statement(self):
        columns = [pdf.Column(str(i), i * 10, i * 10 + 5) for i in range(20)]
        self.assertEqual(pdf._place_numbers([pdf.Word('1', 0, 5)], columns), ([], True))

    def test_combined_headers_of_the_banks(self):
        self.assertEqual(map_columns(['Fecha', 'Cheques y otros cargos', 'Depósitos y abonos', 'N° Docto']),
                         {'date': [0], 'debit': [1], 'credit': [2], 'reference': [3]})
        self.assertEqual(map_columns(['Fecha', 'Monto cheques o cargos', 'Monto depósitos o abonos', 'Cuenta de abono']),
                         {'date': [0], 'debit': [1], 'credit': [2]})
