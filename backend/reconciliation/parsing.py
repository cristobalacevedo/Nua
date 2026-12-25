"""
Lectura de cartolas y transferencias recibidas (RF07): `.csv`, `.xlsx` (primera hoja) o `.pdf` con texto (pdf.py lo
vuelve a armar como filas).

- La fila de encabezados se busca en las primeras HEADER_SCAN_ROWS filas: las cartolas de los bancos
  traen antes el nombre del titular, la cuenta y el período.
- Columnas mínimas: la fecha y el monto (o el abono). Opcionales: el cargo, el tipo de movimiento, la
  glosa o descripción, el nombre de quien transfiere, el RUT y el número de operación o referencia.
  Los nombres se reconocen sin importar tildes, mayúsculas ni signos (`COLUMNS`).
- Solo los abonos son movimientos. Los cargos se cuentan y se omiten; las filas sin fecha (saldos,
  totales, notas al pie) se saltan sin aviso; una fila con fecha o monto ilegible, o con fecha futura,
  queda en `errors` con su número de fila (la primera del archivo es la 1).
- Montos en pesos, enteros: "$ 1.234.567", "1234567", "1.234.567,00", "-50.000" o "(50.000)".
- Si no hay columna de RUT, se toma el primer RUT válido de la glosa ("12.345.678-5" o "12345678-5").

Todo es Python puro: las pruebas no necesitan la base de datos (tests_unit.py y tests_pdf.py).
"""
import csv
import io
import re
import unicodedata
import zipfile
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from core.utils import format_rut, validate_rut

MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_MOVEMENTS = 5000
HEADER_SCAN_ROWS = 20
MAX_REPORTED_ERRORS = 20
EXTENSIONS = ('.csv', '.xlsx', '.pdf')

# Encabezados reconocidos, ya normalizados (normalize_header).
COLUMNS = {
    'date': ('fecha', 'fecha movimiento', 'fecha del movimiento', 'fecha operacion', 'fecha de operacion',
             'fecha transaccion', 'fecha contable', 'fecha de pago', 'fecha abono', 'fecha transferencia'),
    'amount': ('monto', 'importe', 'valor', 'monto transferencia', 'monto transferido', 'monto movimiento'),
    'credit': ('abono', 'abonos', 'monto abono', 'monto abonado', 'deposito', 'depositos', 'credito', 'creditos', 'ingreso', 'ingresos'),
    'debit': ('cargo', 'cargos', 'monto cargo', 'giro', 'giros', 'debito', 'debitos', 'egreso', 'egresos'),
    'kind': ('tipo', 'tipo movimiento', 'tipo de movimiento', 'cargo abono'),
    'description': ('descripcion', 'glosa', 'detalle', 'concepto', 'comentario', 'mensaje', 'descripcion movimiento',
                    'glosa movimiento', 'nombre', 'nombre origen', 'nombre ordenante', 'nombre remitente',
                    'titular origen'),
    'rut': ('rut', 'rut origen', 'rut ordenante', 'rut remitente', 'rut emisor', 'rut cliente', 'rut titular'),
    'reference': ('referencia', 'codigo', 'codigo transferencia', 'n operacion', 'n de operacion', 'nro operacion',
                  'numero operacion', 'numero de operacion', 'operacion', 'n documento', 'nro documento',
                  'numero documento', 'documento', 'id transaccion', 'n docto', 'nro docto', 'n doc', 'docto'),
}
# "Monto cheques o cargos", "Depósitos y abonos": encabezados que solo combinan estas palabras.
CREDIT_WORDS = {'abono', 'abonos', 'deposito', 'depositos'}
DEBIT_WORDS = {'cargo', 'cargos', 'giro', 'giros'}
MONEY_WORDS = {'monto', 'montos', 'o', 'y', 'e', 'otro', 'otros', 'otras', 'cheque', 'cheques', 'clp', 'en', 'pesos'}
# Varias columnas pueden aportar a la descripción (glosa y nombre de quien transfiere).
MULTI = {'description'}
DEBIT_KINDS = ('cargo', 'debito', 'giro', 'egreso')

_RUT_RE = re.compile(r'(?<![\d.])(\d{1,2}(?:\.\d{3}){2}|\d{7,8})-?([\dkK])(?![\dkK])')
_DATE_RE = re.compile(r'^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$')
_ISO_RE = re.compile(r'^(\d{4})-(\d{1,2})-(\d{1,2})$')


class StatementError(ValueError):
    """El archivo completo no se puede leer como cartola (tipo, tamaño o columnas)."""


@dataclass(frozen=True)
class ParsedMovement:
    row: int
    date: date
    amount: int
    description: str = ''
    rut: str = ''
    reference: str = ''


@dataclass
class ParsedStatement:
    movements: list = field(default_factory=list)
    debits: int = 0
    errors: list = field(default_factory=list)  # [(fila, mensaje)]


# ── Normalización ──

def normalize_header(value) -> str:
    text = unicodedata.normalize('NFKD', str(value or '')).encode('ascii', 'ignore').decode().lower()
    text = re.sub(r'\(.*?\)', ' ', text)            # "Monto ($)" → "monto"
    text = re.sub(r'[^a-z0-9]+', ' ', text)          # "N° Operación" → "n operacion"
    return ' '.join(text.split())


def _column_for(header: str):
    if not header:
        return None
    for key, names in COLUMNS.items():
        if header in names:
            return key
    words = set(header.split())
    if words <= CREDIT_WORDS | DEBIT_WORDS | MONEY_WORDS and bool(words & CREDIT_WORDS) != bool(words & DEBIT_WORDS):
        return 'credit' if words & CREDIT_WORDS else 'debit'
    for key, names in COLUMNS.items():
        if any(header.startswith(f'{name} ') for name in names):
            return key
    return None


def map_columns(cells) -> dict:
    """{clave: [índices]} de una fila de encabezados; vacío si no es una."""
    mapping = {}
    for index, cell in enumerate(cells):
        key = _column_for(normalize_header(cell))
        if key is None:
            continue
        if key in MULTI:
            mapping.setdefault(key, []).append(index)
        elif key not in mapping:
            mapping[key] = [index]
    return mapping


def is_header(mapping) -> bool:
    return 'date' in mapping and ('amount' in mapping or 'credit' in mapping)


def _round(value):
    """Pesos enteros, redondeando la mitad hacia arriba (12,5 → 13), no al par como round()."""
    try:
        return int(Decimal(str(value)).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    except InvalidOperation as exc:
        raise ValueError(value) from exc


def parse_amount(value):
    """Pesos enteros (con signo) o None si la celda está vacía. ValueError si no es un monto."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return _round(value)
    text = str(value).strip()
    if not text:
        return None
    negative = text.startswith('-') or (text.startswith('(') and text.endswith(')')) or text.endswith('-')
    text = re.sub(r'(?i)clp|\$|\s|[()+-]', '', text)
    if not text:
        return None
    if not re.fullmatch(r'[\d.,]+', text):
        raise ValueError(text)
    if '.' in text and ',' in text:
        decimal = '.' if text.rfind('.') > text.rfind(',') else ','
        thousands = ',' if decimal == '.' else '.'
        text = text.replace(thousands, '').replace(decimal, '.')
    elif '.' in text or ',' in text:
        sep = '.' if '.' in text else ','
        parts = text.split(sep)
        if len(parts) > 1 and all(len(p) == 3 for p in parts[1:]) and parts[0]:
            text = ''.join(parts)                       # separador de miles
        elif len(parts) == 2:
            text = f'{parts[0] or 0}.{parts[1]}'        # decimales
        else:
            raise ValueError(text)
    amount = _round(text)
    return -amount if negative else amount


def parse_date(value):
    """Fecha de la celda o None si está vacía. ValueError si no es una fecha."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()
    if not text:
        return None
    text = re.split(r'[\sT]', text, maxsplit=1)[0]  # sin la hora
    match = _DATE_RE.match(text)
    if match:
        day, month, year = (int(g) for g in match.groups())
        if year < 100:
            year += 2000
        return date(year, month, day)
    match = _ISO_RE.match(text)
    if match:
        year, month, day = (int(g) for g in match.groups())
        return date(year, month, day)
    raise ValueError(text)


def clean_rut_cell(value) -> str:
    """El RUT de la celda en formato canónico, o '' si no es válido."""
    text = str(value or '').strip()
    return format_rut(text) if text and validate_rut(text.replace(' ', '')) else ''


def find_rut(text: str) -> str:
    """El primer RUT válido que aparece en un texto, en formato canónico."""
    for body, dv in _RUT_RE.findall(text or ''):
        candidate = f'{body}-{dv}'
        if validate_rut(candidate):
            return format_rut(candidate)
    return ''


def _text(value) -> str:
    if value is None:
        return ''
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return ' '.join(str(value).split())


# ── Archivos ──

def _read_csv(data: bytes):
    if b'\x00' in data[:4096]:
        raise StatementError('El archivo no es un .csv de texto. Guarda la cartola como .csv o .xlsx.')
    for encoding in ('utf-8-sig', 'cp1252'):
        try:
            text = data.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:  # pragma: no cover - cp1252 decodifica casi todo; queda por si acaso
        raise StatementError('No se pudo leer el texto del archivo.')
    sample = text[:4096]
    try:
        delimiter = csv.Sniffer().sniff(sample, delimiters=';,\t|').delimiter
    except csv.Error:
        delimiter = ';' if sample.count(';') >= sample.count(',') else ','
    return list(csv.reader(io.StringIO(text), delimiter=delimiter))


def _read_xlsx(data: bytes):
    from openpyxl import load_workbook

    if not data.startswith(b'PK\x03\x04'):
        raise StatementError('El archivo no es un .xlsx válido. Guarda la cartola como .xlsx o .csv.')
    try:
        workbook = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except (zipfile.BadZipFile, KeyError, ValueError, OSError) as exc:
        raise StatementError('El archivo no es un .xlsx válido. Guarda la cartola como .xlsx o .csv.') from exc
    try:
        sheet = workbook.worksheets[0]
        return [list(row) for row in sheet.iter_rows(values_only=True)]
    finally:
        workbook.close()


def check_upload(name: str, size: int):
    """Tipo (por la extensión) y tamaño, antes de leer el contenido."""
    lowered = (name or '').lower()
    if lowered.endswith('.xls'):
        raise StatementError('El formato .xls antiguo no se acepta: guarda la cartola como .xlsx o .csv, o súbela en .pdf.')
    if not lowered.endswith(EXTENSIONS):
        raise StatementError('La cartola debe ser un archivo .pdf, .xlsx o .csv.')
    if size <= 0:
        raise StatementError('El archivo está vacío.')
    if size > MAX_FILE_BYTES:
        raise StatementError(f'La cartola pesa más de {MAX_FILE_BYTES // (1024 * 1024)} MB.')


def read_rows(name: str, data: bytes, today: date):
    """Las filas del archivo, como listas de celdas."""
    check_upload(name, len(data))
    if name.lower().endswith('.pdf'):
        from .pdf import read_pdf
        return read_pdf(data, today)
    return _read_xlsx(data) if name.lower().endswith('.xlsx') else _read_csv(data)


def parse_rows(rows, today: date, first_row=None) -> ParsedStatement:
    """Los abonos de una cartola ya leída. StatementError si no encuentra los encabezados. `first_row` es el número del
    primer movimiento (por defecto, su fila en el archivo)."""
    header_index = mapping = None
    for index, cells in enumerate(rows[:HEADER_SCAN_ROWS]):
        candidate = map_columns(cells)
        if is_header(candidate):
            header_index, mapping = index, candidate
            break
    if mapping is None:
        raise StatementError('No se encontraron los encabezados de la cartola: se necesitan al menos una columna '
                             '"Fecha" y una "Monto" (o "Abono").')

    def cell(cells, key):
        indexes = mapping.get(key, [])
        values = [cells[i] for i in indexes if i < len(cells)]
        return values[0] if values else None

    result = ParsedStatement()
    for offset, cells in enumerate(rows[header_index + 1:], start=first_row or header_index + 2):
        cells = list(cells or [])
        if not any(_text(c) for c in cells):
            continue
        raw_date = cell(cells, 'date')
        try:
            day = parse_date(raw_date)
        except ValueError:
            result.errors.append((offset, f'Fecha ilegible: "{_text(raw_date)}".'))
            continue
        if day is None:
            continue  # saldos, totales o notas al pie
        try:
            credit = parse_amount(cell(cells, 'credit')) if 'credit' in mapping else None
            debit = parse_amount(cell(cells, 'debit')) if 'debit' in mapping else None
            amount = parse_amount(cell(cells, 'amount')) if 'amount' in mapping else None
        except ValueError:
            result.errors.append((offset, 'Monto ilegible.'))
            continue
        # Abono y cargo en columnas separadas, o un solo monto con signo (o con su tipo).
        value = credit or (-abs(debit) if debit else None) or amount
        if not value:
            continue  # fila informativa (saldo inicial, sin monto)
        kind = normalize_header(cell(cells, 'kind')) if 'kind' in mapping else ''
        if value < 0 or kind.startswith(DEBIT_KINDS) or kind in ('c', 'd'):
            result.debits += 1
            continue
        credit = value
        if day > today:
            result.errors.append((offset, f'La fecha {day:%d-%m-%Y} es futura.'))
            continue
        description = ' · '.join(t for t in (_text(cells[i]) for i in mapping.get('description', [])
                                             if i < len(cells)) if t)[:500]
        rut = clean_rut_cell(cell(cells, 'rut')) if 'rut' in mapping else ''
        result.movements.append(ParsedMovement(
            row=offset, date=day, amount=credit, description=description,
            rut=rut or find_rut(description), reference=_text(cell(cells, 'reference'))[:100],
        ))
        if len(result.movements) > MAX_MOVEMENTS:
            raise StatementError(f'La cartola trae más de {MAX_MOVEMENTS} abonos: divídela por período.')
    return result


def parse_statement(name: str, data: bytes, today: date) -> ParsedStatement:
    # Un PDF no tiene filas numeradas: se cuentan sus movimientos.
    statement = parse_rows(read_rows(name, data, today), today, 1 if name.lower().endswith('.pdf') else None)
    if not statement.movements:
        if statement.debits:
            raise StatementError('La cartola no trae abonos: solo cargos.')
        raise StatementError('La cartola no trae movimientos legibles.')
    return statement
