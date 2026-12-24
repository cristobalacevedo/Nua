"""
Campos cifrados en reposo (RNF01, core/encryption.py). En Python se usan como cualquier campo; en la base
queda solo el texto cifrado, también en la tabla histórica, que copia el campo.

No admiten búsquedas por contenido (icontains, exact…): el texto cifrado de un mismo valor cambia cada vez.
Para buscar por igualdad se guarda un índice ciego (`encryption.blind_index`), como `Person.email_index`.
"""
import json

from django.core import checks
from django.core.exceptions import FieldError
from django.core.serializers.json import DjangoJSONEncoder
from django.db import models
from django.db.models.lookups import Exact

from .encryption import decrypt, encrypt


class EmptyExact(Exact):
    """`campo=''`: lo único que se puede comparar en la base es si hay dato."""

    def get_prep_lookup(self):
        if self.rhs != '':
            raise FieldError(f"'{self.lhs.target.name}' va cifrado: no se puede buscar por su valor.")
        return self.rhs


class EncryptedFieldMixin:
    """Guarda `dump(valor)` cifrado en una columna de texto y lo lee con `load`."""

    def db_type(self, connection):
        return 'text'

    def get_internal_type(self):
        return 'TextField'

    def dump(self, value):
        return str(value)

    def load(self, text):
        return text

    def get_prep_value(self, value):
        value = super().get_prep_value(value)
        # Vacío no se cifra: "sin dato" no es un dato, y así se puede filtrar por él.
        return value if value in (None, '') else encrypt(self.dump(value))

    def get_db_prep_value(self, value, connection, prepared=False):
        return value if prepared else self.get_prep_value(value)

    def from_db_value(self, value, expression, connection):
        return value if value in (None, '') else self.load(decrypt(value))

    def get_lookup(self, lookup_name):
        return EmptyExact if lookup_name == 'exact' else super().get_lookup(lookup_name) if lookup_name == 'isnull' else None

    def check(self, **kwargs):
        errors = super().check(**kwargs)
        if self.unique or self.db_index:
            errors.append(checks.Error('Un campo cifrado no puede ser único ni tener índice.', obj=self, id='core.E001'))
        return errors


class EncryptedCharField(EncryptedFieldMixin, models.CharField):
    """CharField cifrado: `max_length` limita el texto en claro."""


class EncryptedEmailField(EncryptedFieldMixin, models.EmailField):
    pass


class EncryptedTextField(EncryptedFieldMixin, models.TextField):
    pass


class EncryptedFloatField(EncryptedFieldMixin, models.FloatField):
    def dump(self, value):
        return repr(float(value))

    def load(self, text):
        return float(text)


class EncryptedJSONField(EncryptedFieldMixin, models.JSONField):
    """JSON cifrado: no admite consultas por sus claves."""

    def get_prep_value(self, value):
        return None if value is None else encrypt(self.dump(value))

    def dump(self, value):
        return json.dumps(value, cls=DjangoJSONEncoder, ensure_ascii=False)

    def load(self, text):
        return json.loads(text)

    def get_transform(self, name):
        return None


def encrypted_columns(model):
    """Las columnas cifradas de un modelo (o de su histórico)."""
    return [field.column for field in model._meta.local_concrete_fields if isinstance(field, EncryptedFieldMixin)]
