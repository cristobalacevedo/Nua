"""
Identificadores públicos en la API (core.models_base.PublicIdModel).

Lo que tiene `public_id` (la cartera, los usuarios, la corredora, los tipos de propiedad y las
notificaciones) se nombra en la API solo por ese UUID: el `id` de las respuestas, las FK que llegan
y salen, los filtros (?rental=, ?agent=…) y las URL de detalle. El `id` entero queda como clave
interna. Los catálogos globales de Nua (país, región, comuna, banco, tipo de cuenta) son iguales
para todos y siguen con su id.

- PublicIdModelSerializer: `id` es el public_id y las FK a modelos con public_id usan
  PublicIdRelatedField. OrganizationScopedSerializer hereda de aquí.
- PublicIdLookupMixin: las vistas de detalle buscan por public_id (`/api/rentals/<uuid>/`).
- parse_public_id / get_by_public_id: para los parámetros que una vista lee a mano.

Un valor que no es un UUID responde igual que uno que no existe (404 en el detalle, "no existe" en
una FK), así que tampoco sirve para tantear.
"""
import uuid

from django.core.exceptions import ObjectDoesNotExist, ValidationError as DjangoValidationError
from django.http import Http404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers
from rest_framework.exceptions import NotFound
from rest_framework.fields import get_attribute

PUBLIC_ID_FIELD = 'public_id'


def has_public_id(model) -> bool:
    return any(f.name == PUBLIC_ID_FIELD for f in model._meta.get_fields())


def public_id(obj):
    """El identificador público de `obj` como texto (o None)."""
    return str(obj.public_id) if obj is not None else None


def parse_public_id(value):
    """El UUID de `value`, o None si no lo es (un id entero, texto al azar…)."""
    if isinstance(value, uuid.UUID):
        return value
    if not isinstance(value, str):
        return None
    try:
        return uuid.UUID(value.strip())
    except ValueError:
        return None


def get_by_public_id(queryset, value):
    """El registro de `queryset` con ese identificador público, o None (también si no es un UUID)."""
    parsed = parse_public_id(value)
    return queryset.filter(public_id=parsed).first() if parsed is not None else None


class _Ref:
    """Una FK sin el objeto cargado: solo el modelo y su id interno."""

    __slots__ = ('model', 'pk')

    def __init__(self, model, pk):
        self.model, self.pk = model, pk


@extend_schema_field(OpenApiTypes.UUID)
class PublicIdRelatedField(serializers.RelatedField):
    """
    FK por identificador público. Al leer, usa el objeto si ya viene cargado (select_related); si no,
    busca su public_id una sola vez por petición (el titular de una corredora, quien creó cada
    registro…). Al escribir, solo acepta un UUID de un registro del queryset.
    """

    default_error_messages = {
        'required': 'Este campo es requerido.',
        'does_not_exist': 'No existe.',
        'incorrect_type': 'No existe.',
    }

    def use_pk_only_optimization(self):
        return False

    def get_attribute(self, instance):
        owner = get_attribute(instance, self.source_attrs[:-1])
        if owner is None:
            return None
        name = self.source_attrs[-1]
        try:
            field = owner._meta.get_field(name)
        except Exception:
            return getattr(owner, name)
        if field.is_cached(owner):
            return getattr(owner, name)
        pk = getattr(owner, field.attname)
        return _Ref(field.related_model, pk) if pk is not None else None

    def to_representation(self, value):
        if not isinstance(value, _Ref):
            return str(value.public_id)
        cache = self.context.setdefault('_public_ids', {})
        key = (value.model._meta.label, value.pk)
        if key not in cache:
            found = value.model._base_manager.filter(pk=value.pk).values_list('public_id', flat=True).first()
            cache[key] = str(found) if found is not None else None
        return cache[key]

    def to_internal_value(self, data):
        parsed = parse_public_id(data)
        if parsed is None:
            self.fail('does_not_exist')
        try:
            return self.get_queryset().get(public_id=parsed)
        except (ObjectDoesNotExist, DjangoValidationError, TypeError, ValueError):
            self.fail('does_not_exist')

    def get_choices(self, cutoff=None):
        queryset = self.get_queryset()
        if queryset is None:
            return {}
        if cutoff is not None:
            queryset = queryset[:cutoff]
        return {str(item.public_id): self.display_value(item) for item in queryset}


class PublicIdModelSerializer(serializers.ModelSerializer):
    """ModelSerializer cuyo `id` es el public_id y cuyas FK a modelos con public_id lo usan."""

    def build_relational_field(self, field_name, relation_info):
        field_class, field_kwargs = super().build_relational_field(field_name, relation_info)
        # Una FK a la clave primaria (no a otro campo con to_field, que usa SlugRelatedField).
        if has_public_id(relation_info.related_model) and field_class is self.serializer_related_field:
            field_class = PublicIdRelatedField
        return field_class, field_kwargs

    def get_fields(self):
        fields = super().get_fields()
        if 'id' in fields and has_public_id(self.Meta.model):
            fields['id'] = serializers.UUIDField(source=PUBLIC_ID_FIELD, read_only=True)
        return fields


class PublicIdLookupMixin:
    """
    Detalle por identificador público: `/api/<recurso>/<uuid>/`. Un id entero, un UUID que no existe
    y uno de otra corredora responden el mismo 404, con el mismo mensaje.
    """

    lookup_field = PUBLIC_ID_FIELD

    def get_object(self):
        try:
            return super().get_object()
        except Http404:
            raise NotFound()
