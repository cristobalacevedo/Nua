import uuid

from django.contrib.postgres.functions import RandomUUID
from django.db import models
from django.utils import timezone
from simple_history.models import HistoricalRecords

class TimeStampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    history = HistoricalRecords(inherit=True)

    class Meta:
        abstract = True


class PublicIdModel(models.Model):
    """
    Identificador público (UUID v4 aleatorio) de lo que la API muestra: contratos, cuotas, personas,
    propiedades, usuarios, la corredora… El `id` entero sigue siendo la clave interna para las
    relaciones, pero no sale de la API ni de las URL: un número correlativo se adivina y deja ver
    cuántos registros hay en toda la plataforma (core/public_ids.py).

    `default` lo genera Python al crear; `db_default` (gen_random_uuid() de PostgreSQL) le da uno
    distinto a cada fila existente al agregar el campo en una migración, y a lo que se inserte fuera
    del ORM.
    """

    public_id = models.UUIDField(default=uuid.uuid4, db_default=RandomUUID(), unique=True, editable=False,
                                 verbose_name='identificador público')

    class Meta:
        abstract = True
