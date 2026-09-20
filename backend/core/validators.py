from django.core.exceptions import ValidationError
from .utils import validate_rut, clean_rut

def rut_validator(value):
    if not validate_rut(value):
        raise ValidationError(
            'RUT inválido.',
            params={'value': value},
        )
