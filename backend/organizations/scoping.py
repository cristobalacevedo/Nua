"""
Aislamiento entre corredoras y visibilidad dentro de la corredora (plan, secciones 4.4 y 4.5).

1. IsOrganizationMember (permiso por defecto): la API de la corredora exige que el usuario pertenezca
   a una. El staff de la plataforma y un superusuario sin corredora reciben 403.
2. OrganizationScopedMixin (vistas): el queryset se filtra por la corredora del usuario, que sale
   siempre de la base de datos (request.user.organization_id), nunca del token ni del payload. Si la
   corredora usa "solo las propias", un Corredor ve además solo lo que tiene a su cargo (visible_to).
   El Invitado solo lee (OrganizationRolePolicy).
3. OrganizationScopedSerializer (serializers): cada FK que llega del cliente solo acepta registros que
   el usuario ve; un id ajeno responde igual que uno inexistente ("no existe"), así no sirve de oráculo.

OrganizationFilterSet hace lo mismo con los filtros (?property=, ?tenant=…). La guardia en
organizations/tests_isolation.py falla si un ViewSet nuevo no usa el mixin ni está declarado global.
"""
from django.apps import apps
from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Exists, OuterRef, Q
from django_filters import rest_framework as filters
from rest_framework.permissions import SAFE_METHODS, BasePermission

from core.public_ids import (
    PUBLIC_ID_FIELD, PublicIdLookupMixin, PublicIdModelSerializer, PublicIdRelatedField, has_public_id,
)

# Camino desde cada modelo de la cartera hasta el corredor a cargo de su propiedad.
AGENT_PATHS = {
    'properties.Property': 'agent',
    'properties.Rental': 'property__agent',
    'properties.Payment': 'rental__property__agent',
    'properties.Expense': 'property__agent',
    'properties.PropertyImage': 'property__agent',
}


def organization_id_of(request):
    user = getattr(request, 'user', None)
    return getattr(user, 'organization_id', None) if user is not None and user.is_authenticated else None


def has_organization_field(model):
    return any(f.name == 'organization' for f in model._meta.get_fields())


def scope_queryset(queryset, organization_id):
    """
    Registros de la corredora. Si el campo admite nulo (catálogos como PropertyType), también los
    globales de Nua; en los usuarios, el nulo es el staff y no se incluye. Sin corredora no hay
    nada: falla cerrado.
    """
    if organization_id is None:
        return queryset.none()
    field = queryset.model._meta.get_field('organization')
    if field.null and queryset.model._meta.label != settings.AUTH_USER_MODEL:
        return queryset.filter(Q(organization_id=organization_id) | Q(organization__isnull=True))
    return queryset.filter(organization_id=organization_id)


def sees_all_properties(user) -> bool:
    """Todos ven toda la cartera, salvo el Corredor (USER) de una corredora con "solo las propias"."""
    if not user or not user.is_authenticated or user.is_superuser or user.role != 'USER':
        return True
    organization = user.organization
    return organization is None or not organization.restricts_properties


def filter_by_agent(queryset, agent):
    """
    Lo que está a cargo de `agent`: sus propiedades y lo que cuelga de ellas (contratos, cuotas,
    gastos y fotos); los propietarios y arrendatarios ligados a ellas o que registró; y las
    evaluaciones de riesgo de esas personas o contratos, o que hizo. Otros modelos no cambian.
    """
    label = queryset.model._meta.label
    if label in AGENT_PATHS:
        return queryset.filter(**{AGENT_PATHS[label]: agent})
    if label == 'people.Person':
        Property, Rental = apps.get_model('properties', 'Property'), apps.get_model('properties', 'Rental')
        return queryset.filter(
            Q(Exists(Property.objects.filter(landlord=OuterRef('pk'), agent=agent)))
            | Q(Exists(Rental.objects.filter(tenant=OuterRef('pk'), property__agent=agent)))
            | Q(created_by=agent)
        )
    if label == 'properties.RiskAssessment':
        Person = apps.get_model('people', 'Person')
        persons = filter_by_agent(Person.objects.all(), agent).values('pk')
        return queryset.filter(Q(rental__property__agent=agent) | Q(person__in=persons) | Q(created_by=agent))
    return queryset


def scope_for_user(queryset, user):
    """La corredora del usuario y, si es un Corredor con "solo las propias", lo que tiene a su cargo."""
    organization_id = getattr(user, 'organization_id', None) if user is not None and user.is_authenticated else None
    queryset = scope_queryset(queryset, organization_id)
    if organization_id is not None and not sees_all_properties(user):
        queryset = filter_by_agent(queryset, user)
    return queryset


class IsOrganizationMember(BasePermission):
    message = "Tu cuenta no pertenece a ninguna corredora."

    def has_permission(self, request, view):
        return organization_id_of(request) is not None


class SeesWholePortfolio(BasePermission):
    """Lo que abarca toda la cartera (conciliación, liquidaciones): no es para el Corredor de "solo las propias"."""

    message = "Esto abarca toda la cartera de la corredora y tu cuenta ve solo las propiedades a tu cargo."

    def has_permission(self, request, view):
        return sees_all_properties(request.user)


class OrganizationRolePolicy(BasePermission):
    """En la cartera, el Invitado (GUEST) solo lee: pensado para un contador (plan, sección 4.2)."""

    message = "Tu rol es Invitado: solo puedes consultar."

    def has_permission(self, request, view):
        from accounts.permissions import can_write_portfolio

        return request.method in SAFE_METHODS or can_write_portfolio(request.user)


class OrganizationScopedMixin(PublicIdLookupMixin):
    """
    Para los ViewSets de la cartera: lista, detalle, edición y borrado solo ven lo que el usuario ve
    (un id ajeno da 404) y lo que se crea queda en su corredora, registrado a su nombre. Las acciones
    propias (summary, dashboard) usan self.scope(queryset) con el mismo criterio. El detalle se busca
    por el identificador público (core/public_ids.py), nunca por el id entero.
    """

    def get_permissions(self):
        return [*super().get_permissions(), OrganizationRolePolicy()]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        # Montos en pesos de los contratos en UF: la primera petición del día los pone al día.
        from properties.uf_canon import refresh_uf_amounts
        refresh_uf_amounts(organization_id_of(request))

    def scope(self, queryset):
        return scope_for_user(queryset, self.request.user)

    def get_queryset(self):
        queryset = super().get_queryset()
        if getattr(self, 'swagger_fake_view', False):
            return queryset.none()
        return self.scope(queryset)

    def perform_create(self, serializer):
        extra = {'organization_id': organization_id_of(self.request)}
        if any(f.name == 'created_by' for f in serializer.Meta.model._meta.get_fields()):
            extra['created_by'] = self.request.user
        save_reporting_duplicates(serializer, **extra)

    def perform_update(self, serializer):
        save_reporting_duplicates(serializer)


def save_reporting_duplicates(serializer, **kwargs):
    """
    Guarda y, si choca con una restricción única de la base (RUT de la persona, rol del SII), responde el
    mismo 400 que la validación del serializer. Pasa cuando dos peticiones guardan el mismo dato a la vez:
    las dos validan antes de que la otra guarde y la segunda choca en el INSERT
    (properties/tests_concurrency.py). Al validar de nuevo, la fila de la otra ya se ve y el serializer
    explica el problema; si la validación no lo explica, el error sigue su curso.
    """
    try:
        with transaction.atomic():
            return serializer.save(**kwargs)
    except IntegrityError:
        serializer.run_validation(serializer.initial_data)
        raise


class OrganizationScopedSerializer(PublicIdModelSerializer):
    """
    ModelSerializer que deja `organization` de solo lectura y limita los querysets de sus campos FK
    (simples o múltiples) a lo que ve quien hace la petición. Sin request no acepta ninguno. Como
    PublicIdModelSerializer, nombra cada registro por su identificador público.
    """

    def get_fields(self):
        fields = super().get_fields()
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        fields.pop('deleted_at', None)  # lo eliminado no se ve: no hay nada que informar (core/soft_delete.py)
        for name, field in fields.items():
            if name == 'organization':
                fields[name] = PublicIdRelatedField(read_only=True)
                continue
            relation = getattr(field, 'child_relation', field)
            queryset = getattr(relation, 'queryset', None)
            if queryset is not None and not relation.read_only and has_organization_field(queryset.model):
                relation.queryset = scope_for_user(queryset, user)
        return fields


class OrganizationFilterSet(filters.FilterSet):
    """
    FilterSet que limita los filtros por FK (?property=, ?rental=…) a lo que ve el usuario y los
    recibe por identificador público.
    """

    def __init__(self, *args, request=None, **kwargs):
        super().__init__(*args, request=request, **kwargs)
        user = getattr(request, 'user', None)
        for f in self.filters.values():
            queryset = getattr(f, 'queryset', None)
            if queryset is None or callable(queryset):
                continue
            if has_organization_field(queryset.model):
                f.queryset = scope_for_user(queryset, user)
            if has_public_id(queryset.model):
                f.extra['to_field_name'] = PUBLIC_ID_FIELD


class OrganizationFilterBackend(filters.DjangoFilterBackend):
    """DjangoFilterBackend cuyos filtros automáticos (filterset_fields) usan OrganizationFilterSet."""

    filterset_base = OrganizationFilterSet
