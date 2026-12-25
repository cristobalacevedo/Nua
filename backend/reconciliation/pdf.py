"""
Cartolas en PDF (RF07): el PDF *con texto* que se descarga del banco. No hay reconocimiento de imágenes: un
PDF escaneado o una foto se rechazan con un mensaje que lo explica.

Un PDF no tiene celdas, solo caracteres con su posición. `read_pdf` los vuelve a armar como tabla y entrega las
mismas filas que una planilla (encabezados y celdas), así que las reglas de parsing.py son las mismas:

- **Encabezados**, en una o varias líneas ("MONTO DEPOSITOS" / "O ABONOS"), y se repiten en cada página.
- **Columnas**: cada monto va a la columna cuyo encabezado le queda más cerca, sin alterar el orden.
- **Cargo o abono**: si la cartola trae el saldo, manda la aritmética. Un monto que calza con el saldo solo
  como cargo es un cargo, aunque por su posición pareciera un abono. Sin saldo y con la posición en duda, el
  monto queda ilegible (la fila se informa): nunca se adivina.
- **Fechas sin año** ("02/12"): el año sale del período de la cartola ("HASTA : 31/12/2026") o, si no lo trae,
  es el último en que esa fecha ya pasó.
- La glosa de varias líneas se une a su movimiento (ahí puede venir el RUT o el código de pago): cada línea sin fecha
  es del movimiento que tiene más cerca, el de arriba o, si la celda está centrada, el de abajo (DEF-34).
"""
import io
import re
from dataclasses import dataclass
from datetime import date
from itertools import combinations

from .parsing import (
    CREDIT_WORDS, DEBIT_WORDS, StatementError, is_header, map_columns, normalize_header, parse_amount, parse_date,
)

MAX_PAGES = 60
HEADER_LINES = 4        # líneas que puede ocupar el encabezado
# Hasta qué hueco dos palabras son de la misma celda, en tamaños de letra: si las separa un espacio escrito (en una
# letra de ancho fijo mide 0,6) o si solo están cerca.
SPACE_GAP, BARE_GAP = 0.9, 0.4
DOUBT = 6               # puntos de diferencia bajo los que la posición no decide entre cargo y abono
CONTINUATION_LINES = 3  # líneas de glosa bajo un movimiento
MAX_COLUMNS, MAX_NUMBERS = 12, 5  # más que eso no es una cartola
OTHER_FORMATS = 'Descarga la cartola desde el sitio del banco o súbela como .xlsx o .csv.'

TITLES = {'date': 'Fecha', 'description': 'Descripción', 'rut': 'RUT', 'reference': 'Referencia', 'kind': 'Tipo',
          'debit': 'Cargo', 'credit': 'Abono', 'amount': 'Monto'}
TEXT_KEYS = ('description', 'rut', 'reference', 'kind')
MONEY_KEYS = ('credit', 'debit', 'amount')
_MONEY_RE = re.compile(r'^[-+(]?\$?-?(\d{1,3}(\.\d{3})+(,\d{1,2})?|\d{1,3}(,\d{3})+(\.\d{1,2})?)\)?-?$|^-?\$-?\d+$')
_CUT_RUT_RE = re.compile(r'^\d{1,2}\.\d{3}\.\d{3}-$')  # al final de un texto es un RUT cortado, no un monto negativo
_DIGITS_RE = re.compile(r'^[-+(]?\d+\)?-?$')
_SHORT_DATE_RE = re.compile(r'^(\d{1,2})[/-](\d{1,2})$')
_DATE_WORD_RE = re.compile(r'^\d{1,2}[/-]\d{1,2}$|^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$|^\d{4}-\d{1,2}-\d{1,2}$')
_FULL_DATE_RE = re.compile(r'\b\d{1,2}[/.-]\d{1,2}[/.-]\d{4}\b')
_UNTIL_RE = re.compile(r'\b(?:hasta|al)\b[\s:]*(?:el\s+)?(\d{1,2}[/.-]\d{1,2}[/.-]\d{4})', re.IGNORECASE)
_OPENING_RE = re.compile(r'\bsaldo (inicial|anterior)\b')
_SUMMARY_RE = re.compile(r'\b(saldo|saldos|total|totales|subtotal|resumen)\b')


@dataclass(frozen=True)
class Word:
    text: str
    x0: float
    x1: float
    spaced: bool = False  # la separa un espacio de la palabra anterior

    def distance(self, other):
        """Qué tan alineados están: por la izquierda, por la derecha o por el centro, lo que calce mejor."""
        return min(abs(self.x0 - other.x0), abs(self.x1 - other.x1),
                   abs(self.x0 + self.x1 - other.x0 - other.x1) / 2)


@dataclass
class Line:
    y: float
    size: float
    words: list

    @property
    def text(self):
        return ' '.join(w.text for w in self.words)


@dataclass(frozen=True)
class Column(Word):
    key: str | None = None  # None: no se usa (sucursal, saldo…)

    @property
    def is_balance(self):
        return self.key is None and normalize_header(self.text).startswith('saldo')


# ── Del PDF a líneas de palabras ──

def _characters(item):
    from pdfminer.layout import LTChar, LTContainer

    if isinstance(item, LTChar):
        if item.upright and item.size > 0:
            yield item
    elif isinstance(item, LTContainer):
        for child in item:
            yield from _characters(child)


def _words(characters):
    """Las palabras de una línea: las separa un espacio o un hueco."""
    words, text, x0, last, spaced = [], '', 0.0, None, False
    for char in sorted(characters, key=lambda c: c.x0):
        value = char.get_text()
        if last is not None and value == last.get_text() and char.x0 - last.x0 < last.size * 0.1:
            continue  # negrita hecha imprimiendo dos veces la misma letra
        if text and (value.isspace() or char.x0 - last.x1 > char.size * 0.2):
            words.append(Word(text, x0, last.x1, spaced))
            text, spaced = '', False
        if value.isspace():
            spaced = True
            continue
        x0 = x0 if text else char.x0
        text += value
        last = char
    if text:
        words.append(Word(text, x0, last.x1, spaced))
    return words


def _page_lines(page):
    lines, current = [], []
    for char in sorted(_characters(page), key=lambda c: -(c.y0 + c.y1)):
        center = (char.y0 + char.y1) / 2
        if current and (current[0].y0 + current[0].y1) / 2 - center > current[0].size * 0.4:
            lines.append(current)
            current = []
        current.append(char)
    if current:
        lines.append(current)
    result = []
    for chars in lines:
        words = _words(chars)
        if words:
            result.append(Line((chars[0].y0 + chars[0].y1) / 2, max(c.size for c in chars), words))
    return result


def read_lines(data: bytes) -> list:
    """Las líneas de cada página. StatementError si el PDF tiene clave, está dañado o no trae texto."""
    from pdfminer.converter import PDFPageAggregator
    from pdfminer.pdfdocument import PDFDocument, PDFPasswordIncorrect
    from pdfminer.pdfinterp import PDFPageInterpreter, PDFResourceManager
    from pdfminer.pdfpage import PDFPage
    from pdfminer.pdfparser import PDFParser

    if b'%PDF-' not in data[:1024]:
        raise StatementError('El archivo no es un .pdf válido. ' + OTHER_FORMATS)
    try:
        document = PDFDocument(PDFParser(io.BytesIO(data)))
        manager = PDFResourceManager()
        device = PDFPageAggregator(manager, laparams=None)
        interpreter = PDFPageInterpreter(manager, device)
        pages = []
        for number, page in enumerate(PDFPage.create_pages(document)):
            if number == MAX_PAGES:
                raise StatementError(f'La cartola tiene más de {MAX_PAGES} páginas: divídela por período.')
            interpreter.process_page(page)
            pages.append(_page_lines(device.get_result()))
    except StatementError:
        raise
    except PDFPasswordIncorrect as exc:
        raise StatementError('El PDF tiene clave: guárdalo sin ella o sube la cartola como .xlsx o .csv.') from exc
    except Exception as exc:  # un PDF dañado hace fallar al lector con errores de cualquier tipo
        raise StatementError('No se pudo leer el PDF: puede estar dañado. ' + OTHER_FORMATS) from exc

    words = [w.text for lines in pages for line in lines for w in line.words]
    if sum('(cid:' not in text for text in words) * 2 <= len(words):  # sin texto, o en una letra sin traducción
        raise StatementError('El PDF no trae texto que se pueda leer: es una imagen o un documento escaneado. '
                             + OTHER_FORMATS)
    return pages


# ── De líneas a tabla ──

def _phrases(line):
    """Palabras seguidas, separadas solo por un espacio: [[Word, …], …]."""
    groups = []
    for word in line.words:
        if groups and word.x0 - groups[-1][-1].x1 <= line.size * (SPACE_GAP if word.spaced else BARE_GAP):
            groups[-1].append(word)
        else:
            groups.append([word])
    return groups


def _joined(words):
    return Word(' '.join(w.text for w in words), words[0].x0, words[-1].x1)


def _has_values(line):
    return any(_MONEY_RE.match(w.text) or _DATE_WORD_RE.match(w.text) for w in line.words)


def _stacked(lines):
    """Las celdas de un encabezado de varias líneas: se unen las que quedan una sobre otra."""
    cells = []
    for phrase in (_joined(p) for line in lines for p in _phrases(line)):
        for index, cell in enumerate(cells):
            if phrase.x0 < cell.x1 and cell.x0 < phrase.x1:
                cells[index] = Word(f'{cell.text} {phrase.text}', min(cell.x0, phrase.x0), max(cell.x1, phrase.x1))
                break
        else:
            cells.append(phrase)
    return sorted(cells, key=lambda c: c.x0)


def _mixes_sides(cell):
    """Un "Monto" que también dice cargos o abonos son dos columnas pegadas: leerlas como una haría de un cargo un
    abono."""
    return not (CREDIT_WORDS | DEBIT_WORDS).isdisjoint(normalize_header(cell.text).split())


def find_columns(lines):
    """(línea que sigue al encabezado, columnas) del mejor encabezado de la página, o (0, None) si no tiene.
    El mejor separa cargos y abonos; una sola línea de un encabezado de dos puede parecer otra cosa."""
    best, found = 0, (0, None)
    for start in range(len(lines)):
        for end in range(start + 1, min(start + HEADER_LINES, len(lines)) + 1):
            if _has_values(lines[end - 1]):
                break
            cells = _stacked(lines[start:end])
            mapping = map_columns([c.text for c in cells])
            if not is_header(mapping) or any(_mixes_sides(cells[i]) for i in mapping.get('amount', [])):
                continue
            score = 10 * (('credit' in mapping) + ('debit' in mapping)) + len(mapping)
            if score > best:
                keys = {index: key for key, indexes in mapping.items() for index in indexes}
                best = score
                found = end, [Column(c.text, c.x0, c.x1, key=keys.get(i)) for i, c in enumerate(cells)]
    return found


def _tokens(line):
    """Las celdas de una línea: cada frase, con su fecha inicial y sus montos finales aparte."""
    tokens = []
    for words in _phrases(line):
        # "$ 500.000" y "- 500.000" son un solo monto.
        merged = []
        for word in words:
            if merged and merged[-1].text in ('$', '-', '-$', '+') and (_MONEY_RE.match(word.text)
                                                                      or _DIGITS_RE.match(word.text)):
                word = Word(merged[-1].text + word.text, merged[-1].x0, word.x1)
                merged.pop()
            merged.append(word)
        tail = []
        while merged and _MONEY_RE.match(merged[-1].text) and not (merged[1:] and _CUT_RUT_RE.match(merged[-1].text)):
            tail.insert(0, merged.pop())
        if len(merged) > 1 and _DATE_WORD_RE.match(merged[0].text):
            tokens.append(merged.pop(0))
        tokens += [_joined(merged)] if merged else []
        tokens += tail
    return tokens


def _place_numbers(numbers, columns):
    """La columna de cada número, de izquierda a derecha y sin repetir, con la menor distancia total.
    Devuelve ([columna, …], ¿la posición deja en duda si algo es cargo o abono?)."""
    def cost(number, column):
        far = 1000 if _MONEY_RE.match(number.text) and column.key in TEXT_KEYS else 0
        return number.distance(column) + far

    options = [c for c in columns if c.key != 'date']
    if len(options) > MAX_COLUMNS or len(numbers) > min(MAX_NUMBERS, len(options)):
        return [], True
    ranked = sorted(((sum(map(cost, numbers, chosen)), chosen) for chosen in combinations(options, len(numbers))),
                    key=lambda pair: pair[0])
    best_cost, best = ranked[0]

    def sides(chosen):
        return [c.key for c in chosen if c.key in ('credit', 'debit')]
    doubt = any(total - best_cost < DOUBT and sides(chosen) != sides(best) for total, chosen in ranked[1:])
    return list(best), doubt


def _text_key(token, columns):
    """A qué corresponde un texto: la glosa, el RUT, la referencia o el tipo si está bajo ese encabezado; lo demás (la
    sucursal, el canal) va al final de la glosa, así no se pierde nada que identifique al arrendatario."""
    options = [c for c in columns if c.key in TEXT_KEYS or (c.key is None and not c.is_balance)]
    nearest = min(options, key=token.distance, default=None)
    return nearest.key or 'other' if nearest is not None else 'description'


def _year_for(day, month, until):
    """El último año en que esa fecha no pasa de `until` (también para un 29 de febrero)."""
    for year in range(until.year, until.year - 5, -1):
        try:
            found = date(year, month, day)
        except ValueError:
            continue
        if found <= until:
            return found
    return None


def _until(lines, today):
    """El último día de la cartola: "HASTA : 31/12/2026", la fecha más nueva antes de la tabla o hoy."""
    text = '\n'.join(line.text for line in lines)
    def dates(found):
        for raw in found:
            try:
                yield parse_date(raw)
            except ValueError:
                continue
    return (max(dates(_UNTIL_RE.findall(text)), default=None)
            or max((d for d in dates(_FULL_DATE_RE.findall(text)) if d <= today), default=today))


def _amount(cells, key):
    try:
        return parse_amount(cells.get(key))
    except ValueError:
        return None


def _day(cells):
    try:
        return parse_date(cells['date'])
    except ValueError:
        return date.min


def _check_with_balance(movements, opening):
    """Corrige con el saldo los cargos y abonos que la posición dejó al revés. Cada tramo entre dos saldos debe
    sumar su diferencia: si solo la suma con el signo contrario, el tramo está al revés. La cartola puede ir de
    la fecha más antigua a la más nueva o al contrario; si es de un solo día, se usa el orden en que más calza."""
    def signed(cells):
        credit, debit = _amount(cells, 'credit'), _amount(cells, 'debit')
        return credit or -(debit or 0)

    def steps(ordered, balance):
        """[(tramo, ¿está al revés?)] de los que calzan, y cuántos tramos hay."""
        fits, total, stretch = [], 0, []
        for cells in ordered:
            stretch.append(cells)
            after = _amount(cells, 'balance')
            if after is None:
                continue
            if balance is not None:
                total += 1
                moved = sum(map(signed, stretch))
                if moved and abs(moved) == abs(after - balance):
                    fits.append((stretch, moved != after - balance))
            balance, stretch = after, []
        return fits, total

    first, last = _day(movements[0]), _day(movements[-1])
    orders = [movements] if first < last else [movements[::-1]] if first > last else [movements, movements[::-1]]
    fits, total = max((steps(ordered, opening) for ordered in orders),
                      key=lambda found: (len(found[0]), -sum(reversed_ for _, reversed_ in found[0])))
    if not fits or len(fits) * 2 < total:
        return
    for stretch, reversed_ in fits:
        for cells in stretch:
            cells['doubt'] = False
            if reversed_:
                cells['credit'], cells['debit'] = cells.get('debit'), cells.get('credit')


def _cells(line, columns, until):
    """Las celdas de una línea; con `date` si es un movimiento."""
    tokens = [t for t in _tokens(line) if any(c.isalnum() for c in t.text)]
    dates = [t for t in tokens if _DATE_WORD_RE.match(t.text)
             and min(columns, key=t.distance).key == 'date']
    cells = {}
    if dates:
        short = _SHORT_DATE_RE.match(dates[0].text)
        cells['date'] = (_year_for(int(short[1]), int(short[2]), until) if short else None) or dates[0].text
    rest = [t for t in tokens if t not in dates[:1]]
    numbers = [t for t in rest if _MONEY_RE.match(t.text) or _DIGITS_RE.match(t.text)]
    placed, cells['doubt'] = _place_numbers(numbers, columns)
    pairs = [(token, 'balance' if column.is_balance else column.key) for token, column in zip(numbers, placed)]
    pairs += [(token, _text_key(token, columns)) for token in rest if token not in numbers]
    for token, key in sorted(pairs, key=lambda pair: pair[0].x0):
        joins = key in (*TEXT_KEYS, 'other') and key in cells
        cells[key] = f'{cells[key]} {token.text}' if joins else token.text
    return cells


def _is_movement(line, columns):
    return any(_DATE_WORD_RE.match(t.text) and min(columns, key=t.distance).key == 'date' for t in _tokens(line))


def _continuation(line, columns):
    """El texto de la segunda línea de una glosa, si está dentro de su columna; si no, ''."""
    index = next((i for i, c in enumerate(columns) if c.key == 'description'), None)
    if index is None:
        return ''
    left = columns[index - 1].x1 - 3 if index else 0
    right = columns[index + 1].x0 + 3 if index + 1 < len(columns) else float('inf')
    inside = [w for w in line.words if w.x0 >= left and w.x1 <= right]
    others = [w for w in line.words if w not in inside and not _MONEY_RE.match(w.text)]
    return '' if others else ' '.join(w.text for w in inside)


def _sentence(*parts):
    """Las partes de una glosa, sin separar un RUT que quedó cortado en su guion ("8.507.949-" / "2")."""
    return re.sub(r'(\d-) (?=[\dkK]\b)', r'\1', ' '.join(filter(None, parts)))


def table_rows(pages, today) -> list:
    """Las filas de la cartola, con encabezados que parsing.py reconoce."""
    columns, until, opening, movements = None, today, None, []
    for lines in pages:
        start, found = find_columns(lines)
        if found and columns is None:
            until = _until(lines[:start], today)
        previous, extra, above = None, 0, []
        # Lo que está antes del encabezado de esta página sigue en las columnas de la anterior.
        for index, line in enumerate(lines):
            if found and index >= start:
                columns = found
            if columns is None:
                continue
            cells = _cells(line, columns, until)
            gap = previous.y - line.y if previous is not None else float('inf')
            below = next((n for n in lines[index + 1:index + 1 + CONTINUATION_LINES] if _is_movement(n, columns)), None)
            text = _continuation(line, columns)
            readable = any(_MONEY_RE.match(w.text) for w in line.words) and not cells['doubt']
            summary = _SUMMARY_RE.search(normalize_header(line.text))
            if 'date' in cells:
                if not readable and not any(key in cells for key in MONEY_KEYS):
                    cells[next(c.key for c in columns if c.key in MONEY_KEYS)] = 'sin monto'
                cells['description'] = _sentence(*above, cells.get('description'))
                movements.append(cells)
                previous, extra, above = line, 0, []
            elif (text and not summary and below is not None and line.y - below.y < min(gap, line.size * 2.5)
                  and not any(key in cells for key in MONEY_KEYS)):
                above.append(text)  # la celda está centrada: es el comienzo de la glosa del movimiento de abajo
            elif gap <= line.size * 5 and not summary and any(key in cells for key in MONEY_KEYS):
                movements.append({**cells, 'date': 'sin fecha'})  # se informa: no se sabe de qué día es
                previous, extra = line, 0
            elif gap <= line.size * 2.5 and not summary and extra < CONTINUATION_LINES and text:
                last = movements[-1]
                last['description'] = _sentence(last.get('description'), text)
                if 'balance' in cells:
                    last.setdefault('balance', cells['balance'])
                previous, extra = line, extra + 1
            else:
                previous = None
                if not movements and _OPENING_RE.search(normalize_header(line.text)):
                    opening = next((parse_amount(w.text) for w in line.words[::-1] if _MONEY_RE.match(w.text)), None)
        columns = found or columns
    if columns is None:
        return []

    for cells in movements:
        cells['description'] = _sentence(cells.get('description'), cells.get('other'))
    keys = [key for key in TITLES if key == 'description' or any(c.key == key for c in columns)]
    if 'credit' in keys and 'debit' in keys:
        if movements:
            _check_with_balance(movements, opening)
        for cells in movements:
            if cells['doubt']:
                cells['credit'], cells['debit'] = 'en duda', None
    return [[TITLES[key] for key in keys], *([cells.get(key) for key in keys] for cells in movements)]


def read_pdf(data: bytes, today: date) -> list:
    rows = table_rows(read_lines(data), today)
    if not rows:
        raise StatementError('No se encontraron los encabezados de la cartola en el PDF: se necesitan al menos una '
                             'columna "Fecha" y una "Monto" (o "Abono"). ' + OTHER_FORMATS)
    return rows
