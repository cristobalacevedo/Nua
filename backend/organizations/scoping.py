"""
Aislamiento entre corredoras en la API (plan, sección 4.4). Tres piezas:

1. IsOrganizationMember (permiso por defecto): la API de la corredora exige que el usuario pertenezca
   a una. El staff de la plataforma y un superusuario sin corredora reciben 403.
2. OrganizationScopedMixin (vistas): el queryset se filtra por la corredora del usuario, que sale
   siempre de la base de datos (request.user.organization_id), nunca del token ni del payload.
3. OrganizationScopedSerializer (serializers): cada FK que llega del cliente solo acepta registros de
   la corredora; un id ajeno responde igual que uno inexistente ("no existe"), así no sirve de oráculo.

OrganizationFilterSet hace lo mismo con los filtros (?property=, ?tenant=…). La guardia en
organizations/tests_isolation.py falla si un ViewSet nuevo no usa el mixin ni está declarado global.
"""
from django.db.models import Q
from django_filters import rest_framework as filters
from rest_framework import serializers
from rest_framework.permissions import BasePermission


def organization_id_of(request):
    user = getattr(request, 'user', None)
    return getattr(user, 'organization_id', None) if user is not None and user.is_authenticated else None


def has_organization_field(model):
    return any(f.name == 'organization' for f in model._meta.get_fields())


def scope_queryset(queryset, organization_id):
    """
    Registros de la corredora. Si el campo admite nulo (catálogos como PropertyType), también los
    globales de Nua. Sin corredora no hay nada: falla cerrado.
    """
    if organization_id is None:
        return queryset.none()
    field = queryset.model._meta.get_field('organization')
    if field.null:
        return queryset.filter(Q(organization_id=organization_id) | Q(organization__isnull=True))
    return queryset.filter(organization_id=organization_id)


class IsOrganizationMember(BasePermission):
    message = "Tu cuenta no pertenece a ninguna corredora."

    def has_permission(self, request, view):
        return organization_id_of(request) is not None


class OrganizationScopedMixin:
    """
    Para los ViewSets de la cartera: lista, detalle, edición y borrado solo ven la corredora del usuario
    (un id ajeno da 404) y lo que se crea queda en esa corredora. Las acciones propias (summary,
    dashboard) usan self.scope(queryset) con el mismo criterio.
    """

    def scope(self, queryset):
        return scope_queryset(queryset, organization_id_of(self.request))

    def get_queryset(self):
        queryset = super().get_queryset()
        if getattr(self, 'swagger_fake_view', False):
            return queryset.none()
        return self.scope(queryset)

    def perform_create(self, serializer):
        serializer.save(organization_id=organization_id_of(self.request))


class OrganizationScopedSerializer(serializers.ModelSerializer):
    """
    ModelSerializer que deja `organization` de solo lectura y limita los querysets de sus campos FK
    (simples o múltiples) a la corredora de quien hace la petición. Sin request no acepta ninguno.
    """

    def get_fields(self):
        fields = super().get_fields()
        request = self.context.get('request')
        organization_id = organization_id_of(request)
        for name, field in fields.items():
            if name == 'organization':
                fields[name] = serializers.PrimaryKeyRelatedField(read_only=True)
                continue
            relation = getattr(field, 'child_relation', field)
            queryset = getattr(relation, 'queryset', None)
            if queryset is not None and not relation.read_only and has_organization_field(queryset.model):
                relation.queryset = scope_queryset(queryset, organization_id)
        return fields


class OrganizationFilterSet(filters.FilterSet):
    """FilterSet que limita los filtros por FK (?property=, ?rental=…) a la corredora del usuario."""

    def __init__(self, *args, request=None, **kwargs):
        super().__init__(*args, request=request, **kwargs)
        organization_id = organization_id_of(request)
        for f in self.filters.values():
            queryset = getattr(f, 'queryset', None)
            if queryset is not None and not callable(queryset) and has_organization_field(queryset.model):
                f.queryset = scope_queryset(queryset, organization_id)


class OrganizationFilterBackend(filters.DjangoFilterBackend):
    """DjangoFilterBackend cuyos filtros automáticos (filterset_fields) usan OrganizationFilterSet."""

    filterset_base = OrganizationFilterSet
