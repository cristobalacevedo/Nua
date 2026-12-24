"""
El PDF de un comprobante o una liquidación, armado desde su contenido guardado (documents/content.py).

`invariant=1` quita la fecha y el identificador al azar que ReportLab pone en el archivo: el mismo documento da
siempre el mismo PDF, byte a byte (mientras no cambie el logo). Anulado, sale con su motivo y la marca ANULADO.
"""
import io

from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from core.dates import month_name_es

from .content import content_hash
from .models import DocumentKind

INK, SOFT, LINE, SIGNAL = (colors.HexColor(c) for c in ('#1d1b16', '#5d594f', '#d8d3c6', '#a63a24'))
BASE = ParagraphStyle('base', fontName='Helvetica', fontSize=9.5, leading=13, textColor=INK)
SMALL = ParagraphStyle('small', parent=BASE, fontSize=8, leading=11, textColor=SOFT)
TITLE = ParagraphStyle('title', parent=BASE, fontName='Helvetica-Bold', fontSize=16, leading=20, spaceAfter=2)
HEADING = ParagraphStyle('heading', parent=BASE, fontName='Helvetica-Bold', fontSize=10.5, spaceBefore=12, spaceAfter=4)
RIGHT = ParagraphStyle('right', parent=BASE, alignment=TA_RIGHT)
WIDTH = letter[0] - 40 * mm


def escape(value) -> str:
    return str(value).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def money(amount: int) -> str:
    return ('-' if amount < 0 else '') + '$' + f'{abs(amount):,}'.replace(',', '.')


def decimal(value: str) -> str:
    """"40123.45" → "40.123,45"."""
    whole, _, cents = value.partition('.')
    return f'{int(whole):,}'.replace(',', '.') + (f',{cents}' if cents else '')


def long_date(iso: str) -> str:
    year, month, day = iso[:10].split('-')
    return f'{int(day)} de {month_name_es(int(month))} de {year}'


def short_date(iso: str) -> str:
    year, month, day = iso.split('-')
    return f'{day}-{month}-{year}'


def _rows(pairs):
    table = Table([[Paragraph(escape(label), SMALL), Paragraph(escape(value), BASE)] for label, value in pairs if value],
                  colWidths=[42 * mm, WIDTH - 42 * mm])
    table.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 0),
                               ('TOPPADDING', (0, 0), (-1, -1), 2), ('BOTTOMPADDING', (0, 0), (-1, -1), 2)]))
    return table


def _amounts(rows, total_label, total):
    cells = [[Paragraph(escape(label), BASE), Paragraph(money(amount), RIGHT)] for label, amount in rows]
    cells.append([Paragraph(f'<b>{escape(total_label)}</b>', BASE), Paragraph(f'<b>{money(total)}</b>', RIGHT)])
    table = Table(cells, colWidths=[WIDTH - 40 * mm, 40 * mm])
    table.setStyle(TableStyle([
        ('LINEBELOW', (0, 0), (-1, -2), 0.4, LINE), ('LINEABOVE', (0, -1), (-1, -1), 0.9, INK),
        ('LEFTPADDING', (0, 0), (0, -1), 0), ('RIGHTPADDING', (-1, 0), (-1, -1), 0)]))
    return table


def _grid(header, rows, widths, right):
    head = ParagraphStyle('head', parent=SMALL, fontName='Helvetica-Bold')
    head_right = ParagraphStyle('head_right', parent=head, alignment=TA_RIGHT)
    cell, cell_right = ParagraphStyle('cell', parent=SMALL, textColor=INK), None
    cell_right = ParagraphStyle('cell_right', parent=cell, alignment=TA_RIGHT)
    body = [[Paragraph(escape(text), head_right if i in right else head) for i, text in enumerate(header)]]
    body += [[Paragraph(escape(text), cell_right if i in right else cell) for i, text in enumerate(row)] for row in rows]
    table = Table(body, colWidths=[w * WIDTH for w in widths], repeatRows=1)
    table.setStyle(TableStyle([('LINEBELOW', (0, 0), (-1, 0), 0.9, INK), ('LINEBELOW', (0, 1), (-1, -1), 0.4, LINE),
                               ('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 2),
                               ('RIGHTPADDING', (0, 0), (-1, -1), 2)]))
    return table


def receipt_body(content):
    payment, installment, contract = content['payment'], content['installment'], content['contract']
    rent = f"Arriendo de {installment['month']}"
    if 'amount_uf' in payment:
        rent += (f" ({decimal(payment['amount_uf'])} UF a {decimal(payment['uf_value'])}, "
                 f"UF del {long_date(payment['uf_date'])})")
    rows = [(rent, payment['rent'])]
    if payment['late_fee']:
        rows.append((f"Multa por {payment['days_late']} días de atraso" if payment['days_late'] != 1
                     else 'Multa por 1 día de atraso', payment['late_fee']))
    body = [
        _rows([('Recibido de', f"{content['tenant']['name']}, RUT {content['tenant']['rut']}"),
               ('Propiedad', content['property']),
               ('Propietario', f"{content['landlord']['name']}, RUT {content['landlord']['rut']}"),
               ('Contrato', f"{contract['code']}, del {long_date(contract['start'])} al {long_date(contract['end'])}"),
               ('Cuota', f"{installment['number']} de {installment['of']}, con vencimiento el {long_date(installment['due_date'])}"),
               ('Fecha de pago', long_date(payment['date'])), ('Medio de pago', payment['method'])]),
        Spacer(1, 6 * mm), _amounts(rows, 'Total recibido', content['total']),
    ]
    notes = []
    if contract['late_fee_clause']:
        notes.append(f"Multa por atraso según el contrato: {contract['late_fee_clause']}.")
    if payment['late_fee_waived']:
        notes.append(f"La multa de {money(payment['late_fee_waived'])} por este atraso no se cobró.")
    return body + [Spacer(1, 3 * mm), *(Paragraph(escape(note), SMALL) for note in notes)]


def settlement_body(content):
    totals, account = content['totals'], content['account']
    body = [_rows([('Propietario', f"{content['landlord']['name']}, RUT {content['landlord']['rut']}"),
                   ('Período', content['month_label'].capitalize()),
                   ('Cuenta', f"{account['bank']}, {account['type']}, terminada en {account['last_digits']}")])]
    if content['payments']:
        body += [Paragraph('Arriendos cobrados', HEADING), _grid(
            ['Pago', 'Propiedad y arrendatario', 'Cuota', 'Arriendo', 'Multa', 'Comisión'],
            [[short_date(p['date']), f"{p['property']} · {p['tenant']}", p['installment'], money(p['rent']),
              money(p['late_fee']) if p['late_fee'] else '—',
              f"{money(p['commission'])} ({p['commission_percent'].rstrip('0').rstrip('.').replace('.', ',')} %)"
              if p['commission'] else '—'] for p in content['payments']],
            (.12, .34, .16, .13, .10, .15), {3, 4, 5})]
    if content['expenses']:
        body += [Paragraph('Gastos de sus propiedades', HEADING), _grid(
            ['Fecha', 'Propiedad', 'Detalle', 'Monto'],
            [[short_date(e['date']), e['property'], f"{e['category']}: {e['description']}", money(e['amount'])]
             for e in content['expenses']], (.12, .36, .37, .15), {3})]
    rows = [('Arriendos cobrados', totals['rent'])]
    rows += [(label, sign * totals[key]) for label, key, sign in (
        ('Multas por atraso', 'late_fees', 1), ('Comisión de administración (IVA incluido)', 'commission', -1),
        ('Gastos', 'expenses', -1)) if totals[key]]
    label = 'Total a transferir' if content['total'] >= 0 else 'Saldo en contra del propietario'
    return body + [Spacer(1, 7 * mm), _amounts(rows, label, content['total'])]


def _logo(organization):
    """El logo actual de la corredora (es del membrete, no del contenido); None si no tiene o no se puede leer."""
    if not organization.logo:
        return None
    try:
        with organization.logo.storage.open(organization.logo.name) as file:
            return ImageReader(io.BytesIO(file.read()))
    except Exception:
        return None


def render(document) -> bytes:
    content, organization = document.content, document.content['organization']
    voided = document.void_or_none
    title = 'Comprobante de pago de arriendo' if document.kind == DocumentKind.RECEIPT else 'Liquidación de arriendos'
    story = [
        Paragraph(escape(organization['name']), ParagraphStyle('org', parent=BASE, fontName='Helvetica-Bold')),
        Paragraph(escape(' · '.join(filter(None, [f"RUT {organization['rut']}", organization['address'],
                                                  organization['email'], organization['phone']]))), SMALL),
        Spacer(1, 8 * mm), Paragraph(title, TITLE),
        Paragraph(f"N.º {document.code} · emitido el {long_date(content['issued_at'])} a las {content['issued_at'][11:16]}"
                  + (f" por {escape(content['issued_by'])}" if content['issued_by'] else ''), SMALL),
        Spacer(1, 6 * mm),
    ]
    if voided is not None:
        story += [Paragraph(f'<b>ANULADO</b> · {escape(voided.reason)}',
                            ParagraphStyle('void', parent=BASE, textColor=SIGNAL)), Spacer(1, 4 * mm)]
    story += receipt_body(content) if document.kind == DocumentKind.RECEIPT else settlement_body(content)

    logo = _logo(document.organization)

    def frame(canvas, _doc):
        canvas.saveState()
        if logo is not None and canvas.getPageNumber() == 1:
            canvas.drawImage(logo, letter[0] - 60 * mm, letter[1] - 32 * mm, 40 * mm, 16 * mm, mask='auto',
                             preserveAspectRatio=True, anchor='ne')
        canvas.setFont('Helvetica', 7)
        canvas.setFillColor(SOFT)
        canvas.drawString(20 * mm, 12 * mm, f'{document.code} · código de verificación {document.content_hash[:16]}')
        canvas.drawRightString(letter[0] - 20 * mm, 12 * mm, f'Página {canvas.getPageNumber()}')
        if voided is not None:
            canvas.setFillColor(SIGNAL, alpha=0.12)
            canvas.setFont('Helvetica-Bold', 90)
            canvas.translate(letter[0] / 2, letter[1] / 2)
            canvas.rotate(35)
            canvas.drawCentredString(0, 0, 'ANULADO')
        canvas.restoreState()

    buffer = io.BytesIO()
    SimpleDocTemplate(buffer, pagesize=letter, leftMargin=20 * mm - 6, rightMargin=20 * mm - 6, topMargin=18 * mm,
                      bottomMargin=20 * mm, invariant=1, title=f'{title} {document.code}',
                      author=organization['name']).build(story, onFirstPage=frame, onLaterPages=frame)
    return buffer.getvalue()


def is_intact(document) -> bool:
    """La huella del contenido guardado sigue siendo la del día en que se emitió."""
    return content_hash(document.content) == document.content_hash
