"""
Cifrado en reposo de los datos sensibles (RNF01, Ley 21.719): AES-256 en modo GCM, campo por campo.

- Cada valor se guarda como texto `enc:v1:<base64(nonce | cifrado | etiqueta)>`. El nonce es aleatorio, así
  dos valores iguales no se parecen, y la etiqueta hace que un valor alterado en la base no se pueda leer.
- La clave sale de FIELD_ENCRYPTION_KEYS (32 bytes en base64, separadas por coma): la primera cifra y todas
  descifran. Sin ella se deriva de SECRET_KEY, lo que sirve en desarrollo; en producción, core.W001 avisa que
  falta. La derivada sigue sirviendo para descifrar, así se puede definir una clave propia más tarde.
- Para rotar la clave se agrega la nueva al principio y se corre `manage.py encrypt_fields`, que vuelve a
  cifrar todo con ella; después se puede quitar la anterior.
- `blind_index` es un HMAC del valor normalizado: permite buscar por igualdad (el correo de una persona) sin
  guardar el valor en claro.

Los campos de los modelos que usan esto están en core/fields.py.
"""
import base64
import binascii
import hashlib
import hmac
import os
from functools import lru_cache

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

PREFIX = 'enc:v1:'
KEY_BYTES = 32  # AES-256
NONCE_BYTES = 12


class DecryptionError(Exception):
    """Un valor cifrado que ninguna clave configurada abre: falta la clave con que se guardó o fue alterado."""


@lru_cache(maxsize=8)
def _parse_keys(configured, secret_key):
    keys = []
    for value in filter(None, (part.strip() for part in configured.split(','))):
        try:
            key = base64.b64decode(value, validate=True)
        except (binascii.Error, ValueError):
            key = b''
        if len(key) != KEY_BYTES:
            raise ImproperlyConfigured('FIELD_ENCRYPTION_KEYS: cada clave son 32 bytes en base64 '
                                       '(python -c "import base64, os; print(base64.b64encode(os.urandom(32)).decode())").')
        keys.append(key)
    return (*keys, hashlib.sha256(f'field-encryption:{secret_key}'.encode()).digest())


def _keys():
    return _parse_keys(settings.FIELD_ENCRYPTION_KEYS, settings.SECRET_KEY)


def is_encrypted(value):
    return isinstance(value, str) and value.startswith(PREFIX)


def encrypt_bytes(data: bytes) -> bytes:
    nonce = os.urandom(NONCE_BYTES)
    return nonce + AESGCM(_keys()[0]).encrypt(nonce, data, None)


def decrypt_bytes(data: bytes) -> bytes:
    for key in _keys():
        try:
            return AESGCM(key).decrypt(data[:NONCE_BYTES], data[NONCE_BYTES:], None)
        except (InvalidTag, ValueError):
            continue
    raise DecryptionError('No se pudo descifrar un dato: falta la clave con que se guardó o fue alterado.')


def encrypt(text: str) -> str:
    return PREFIX + base64.b64encode(encrypt_bytes(text.encode())).decode()


def decrypt(value: str) -> str:
    """El texto en claro. Un valor sin el prefijo es anterior al cifrado y se devuelve tal cual."""
    if not is_encrypted(value):
        return value
    try:
        data = base64.b64decode(value[len(PREFIX):], validate=True)
    except (binascii.Error, ValueError):
        raise DecryptionError('Un dato cifrado está dañado.')
    return decrypt_bytes(data).decode()


def blind_index(value) -> str:
    """HMAC-SHA256 del valor sin espacios ni mayúsculas; vacío si no hay valor."""
    normalized = (value or '').strip().lower()
    if not normalized:
        return ''
    key = hashlib.sha256(b'blind-index:' + _keys()[0]).digest()
    return hmac.new(key, normalized.encode(), hashlib.sha256).hexdigest()


# ── Tablas (migraciones y rotación de la clave) ──

def _rewrite(connection, table, pk, columns, transform):
    """Reescribe `columns` de todas las filas de `table` con `transform`. Devuelve cuántas filas cambió."""
    quote = connection.ops.quote_name
    selected = ', '.join(quote(column) for column in (pk, *columns))
    changed = 0
    with connection.cursor() as cursor:
        cursor.execute(f'SELECT {selected} FROM {quote(table)} ORDER BY {quote(pk)}')
        rows = cursor.fetchall()
        for row_pk, *values in rows:
            updates = {column: transform(value) for column, value in zip(columns, values) if value not in (None, '')}
            updates = {column: value for column, value in updates.items() if value != values[columns.index(column)]}
            if updates:
                assignments = ', '.join(f'{quote(column)} = %s' for column in updates)
                cursor.execute(f'UPDATE {quote(table)} SET {assignments} WHERE {quote(pk)} = %s',
                               [*updates.values(), row_pk])
                changed += 1
    return changed


def encrypt_table(connection, table, pk, columns):
    return _rewrite(connection, table, pk, list(columns), lambda v: v if is_encrypted(v) else encrypt(v))


def decrypt_table(connection, table, pk, columns):
    return _rewrite(connection, table, pk, list(columns), decrypt)


def reencrypt_table(connection, table, pk, columns):
    """Cifra con la clave vigente lo que esté en claro o con una clave anterior."""
    return _rewrite(connection, table, pk, list(columns), lambda v: encrypt(decrypt(v)))
