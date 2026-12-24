"""
API de la consola (plan, sección 4.11), en api/backoffice/ con su propio router. Autenticación de la
consola (BackofficeJWTAuthentication) y permisos por rol del staff (sección 5.2):

- Todo el staff lee el Resumen, las corredoras, los planes y la auditoría (Lectura ve el RUT de las
  personas naturales enmascarado).
- Operador y Owner dan de alta y editan corredoras, cambian suscripciones, ajustan límites, convierten,
  transfieren la titularidad y gestionan cuentas de la corredora.
- Solo el Owner crea y edita planes y administra el staff.

Ningún endpoint lee la cartera de una corredora: el uso sale de OrganizationUsage.
"""
from datetime import timedelta

import django_filters
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import filters, mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import SAFE_METHODS, BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.activation import activation_link, expires_at
from accounts.models import PlatformRole
from core.models import Region
from core.utils import format_rut
from organizations.models import Organization, OrganizationKind, Plan, SubscriptionStatus
from . import audit, mfa, services
from .authentication import BackofficeJWTAuthentication
from .models import AuditEntry
from .permissions import IsOwner, IsStaff, StaffCanWrite
from .serializers import (
    SUBSCRIPTION_ACTIONS, AuditEntrySerializer, ConvertToLegalSerializer, LimitsSerializer,
    OrganizationCreateSerializer, OrganizationDetailSerializer, OrganizationListSerializer,
    OrganizationUpdateSerializer, PlanSerializer, ReasonSerializer, StaffSerializer, SubscriptionActionSerializer,
    TeamMemberSerializer, TransferOwnershipSerializer, rut_for,
)

User = get_user_model()


class ConsolePagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = 'page_size'
    max_page_size = 200


class OwnerCanWrite(BasePermission):
    message = "Solo un Owner puede hacer esto."

    def has_permission(self, request, view):
        return request.method in SAFE_METHODS or request.user.platform_role == PlatformRole.OWNER


class ConsoleView:
    """Base de las vistas de la consola: su autenticación, sus permisos y sus filtros (no los de la app)."""

    authentication_classes = [BackofficeJWTAuthentication]
    permission_classes = [IsStaff, StaffCanWrite]
    filter_backends = [django_filters.rest_framework.DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    pagination_class = ConsolePagination
    throttle_classes = []


# ── Corredoras ──

class OrganizationFilter(django_filters.FilterSet):
    kind = django_filters.ChoiceFilter(choices=OrganizationKind.choices)
    status = django_filters.CharFilter(method='filter_status')
    plan = django_filters.CharFilter(field_name='subscription__plan__code')

    class Meta:
        model = Organization
        fields = ('kind', 'status', 'plan')

    def filter_status(self, queryset, name, value):
        """Estado efectivo: `trial` es una prueba vigente y `trial_expired`, una vencida."""
        today = timezone.localdate()
        if value == 'trial':
            return queryset.filter(subscription__status=SubscriptionStatus.TRIAL, subscription__trial_ends_at__gte=today)
        if value == 'trial_expired':
            return queryset.filter(subscription__status=SubscriptionStatus.TRIAL, subscription__trial_ends_at__lt=today)
        if value == 'none':
            return queryset.filter(subscription__isnull=True)
        return queryset.filter(subscription__status=value)


class RutAwareSearch(filters.SearchFilter):
    """Busca también por el RUT escrito sin puntos ni guion."""

    def filter_queryset(self, request, queryset, view):
        term = request.query_params.get(self.search_param, '').strip()
        digits = ''.join(ch for ch in term if ch.isalnum())
        if len(digits) >= 7 and digits[:-1].isdigit():
            matches = queryset.filter(rut=format_rut(digits))
            if matches.exists():
                return matches
        return super().filter_queryset(request, queryset, view)


@extend_schema_view(list=extend_schema(tags=['backoffice']), retrieve=extend_schema(tags=['backoffice']),
                    create=extend_schema(tags=['backoffice'], request=OrganizationCreateSerializer),
                    partial_update=extend_schema(tags=['backoffice'], request=OrganizationUpdateSerializer))
class OrganizationViewSet(ConsoleView, mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    queryset = (Organization.objects.select_related('town__region', 'subscription__plan', 'usage')
                .order_by('display_name', 'id'))
    filter_backends = [django_filters.rest_framework.DjangoFilterBackend, RutAwareSearch, filters.OrderingFilter]
    filterset_class = OrganizationFilter
    search_fields = ['display_name', 'legal_name', 'first_names', 'last_names', 'rut']
    ordering_fields = ['display_name', 'created_at', 'usage__last_activity', 'usage__active_properties']
    http_method_names = ['get', 'post', 'patch', 'head', 'options']

    def get_serializer_class(self):
        return OrganizationListSerializer if self.action == 'list' else OrganizationDetailSerializer

    def respond_detail(self, organization, status_code=status.HTTP_200_OK, **extra):
        organization = self.get_queryset().get(pk=organization.pk)
        return Response({**OrganizationDetailSerializer(organization, context=self.get_serializer_context()).data,
                         **extra}, status=status_code)

    def create(self, request):
        data = OrganizationCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        organization, link = services.create_organization(data.validated_data, actor=request.user, request=request)
        # El enlace de activación del titular se muestra esta única vez.
        return self.respond_detail(organization, status.HTTP_201_CREATED, titular_link=link)

    def partial_update(self, request, pk=None):
        organization = self.get_object()
        data = OrganizationUpdateSerializer(organization, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        services.update_organization(organization, data.validated_data, actor=request.user, request=request)
        return self.respond_detail(organization)

    @extend_schema(tags=['backoffice'], request=LimitsSerializer)
    @action(detail=True, methods=['patch'])
    def limits(self, request, pk=None):
        organization = self.get_object()
        data = LimitsSerializer(data=request.data, context={'organization': organization})
        data.is_valid(raise_exception=True)
        warnings = services.set_limits(organization, dict(data.validated_data), actor=request.user, request=request)
        return self.respond_detail(organization, warnings=warnings)

    @extend_schema(tags=['backoffice'], request=ConvertToLegalSerializer)
    @action(detail=True, methods=['post'], url_path='convert-to-legal')
    def convert_to_legal(self, request, pk=None):
        organization = self.get_object()
        data = ConvertToLegalSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        services.convert_to_legal(organization, data.validated_data, actor=request.user, request=request)
        return self.respond_detail(organization)

    @extend_schema(tags=['backoffice'], request=TransferOwnershipSerializer)
    @action(detail=True, methods=['post'], url_path='transfer-ownership')
    def transfer_ownership(self, request, pk=None):
        organization = self.get_object()
        data = TransferOwnershipSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        services.transfer_ownership(organization, data.validated_data['new_titular'],
                                    reason=data.validated_data['reason'], verification=data.validated_data['verification'],
                                    actor=request.user, request=request)
        return self.respond_detail(organization)

    @extend_schema(tags=['backoffice'], request=SubscriptionActionSerializer)
    @action(detail=True, methods=['post'], url_path=r'subscription/(?P<operation>[a-z-]+)')
    def subscription(self, request, pk=None, operation=None):
        if operation not in SUBSCRIPTION_ACTIONS:
            return Response({'detail': "Acción de suscripción desconocida."}, status=status.HTTP_404_NOT_FOUND)
        organization = self.get_object()
        data = SubscriptionActionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        services.subscription_action(organization, operation, data.validated_data, actor=request.user, request=request)
        return self.respond_detail(organization)

    @extend_schema(tags=['backoffice'], request=None)
    @action(detail=True, methods=['post'], url_path='refresh-usage')
    def refresh_usage(self, request, pk=None):
        organization = self.get_object()
        services.refresh_usage(organization, actor=request.user, request=request)
        return self.respond_detail(organization)

    @extend_schema(tags=['backoffice'])
    @action(detail=True, methods=['get'])
    def users(self, request, pk=None):
        organization = self.get_object()
        members = organization.users.filter(deleted_at__isnull=True).order_by('-role', 'first_name', 'last_name', 'id')
        return Response(TeamMemberSerializer(members, many=True).data)

    @extend_schema(tags=['backoffice'], request=ReasonSerializer)
    @action(detail=True, methods=['post'], url_path=r'users/(?P<uid>\d+)/(?P<operation>reset-link|deactivate|activate)')
    def user_operation(self, request, pk=None, uid=None, operation=None):
        organization = self.get_object()
        user = organization.users.filter(pk=uid, deleted_at__isnull=True).first()
        if user is None:
            return Response({'detail': "No existe esa cuenta en la corredora."}, status=status.HTTP_404_NOT_FOUND)
        data = ReasonSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        result = services.team_operation(organization, user, operation, reason=data.validated_data['reason'],
                                         verification=data.validated_data.get('verification', ''),
                                         actor=request.user, request=request)
        return Response(result)


# ── Planes ──

@extend_schema_view(list=extend_schema(tags=['backoffice']), retrieve=extend_schema(tags=['backoffice']),
                    create=extend_schema(tags=['backoffice']), partial_update=extend_schema(tags=['backoffice']))
class PlanViewSet(ConsoleView, mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
                  mixins.UpdateModelMixin, viewsets.GenericViewSet):
    """Planes por tipo de corredora. Un plan con suscripciones no se borra: se retira de la oferta."""

    permission_classes = [IsStaff, OwnerCanWrite]
    serializer_class = PlanSerializer
    queryset = Plan.objects.annotate(
        active_subscriptions=Count('subscriptions', filter=~Q(subscriptions__status=SubscriptionStatus.CANCELLED)),
    ).order_by('organization_kind', 'price_uf', 'name')
    filterset_fields = ['organization_kind', 'is_offered']
    pagination_class = None
    http_method_names = ['get', 'post', 'patch', 'head', 'options']

    def perform_create(self, serializer):
        with transaction.atomic():
            plan = serializer.save()
            audit.record('plan.create', actor=self.request.user, request=self.request, target=plan,
                         changes={field: str(value) for field, value in serializer.validated_data.items()})

    def perform_update(self, serializer):
        before = {field: str(getattr(serializer.instance, field)) for field in serializer.validated_data}
        with transaction.atomic():
            plan = serializer.save()
            changes = {field: {'before': before[field], 'after': str(getattr(plan, field))}
                       for field in serializer.validated_data if before[field] != str(getattr(plan, field))}
            audit.record('plan.update', actor=self.request.user, request=self.request, target=plan, changes=changes)


# ── Auditoría ──

class AuditFilter(django_filters.FilterSet):
    date__gte = django_filters.DateFilter(field_name='created_at', lookup_expr='date__gte')
    date__lte = django_filters.DateFilter(field_name='created_at', lookup_expr='date__lte')
    action__startswith = django_filters.CharFilter(field_name='action', lookup_expr='startswith')

    class Meta:
        model = AuditEntry
        fields = ('organization', 'actor', 'action')


@extend_schema_view(list=extend_schema(tags=['backoffice']), retrieve=extend_schema(tags=['backoffice']))
class AuditViewSet(ConsoleView, viewsets.ReadOnlyModelViewSet):
    """Solo lectura: la API no tiene métodos para editar ni borrar la auditoría."""

    queryset = AuditEntry.objects.select_related('actor', 'organization')
    serializer_class = AuditEntrySerializer
    filterset_class = AuditFilter
    search_fields = ['reason', 'target_id', 'actor__email']


# ── Staff ──

class StaffViewSet(ConsoleView, mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
                   mixins.UpdateModelMixin, viewsets.GenericViewSet):
    """Cuentas del staff (solo el Owner). Se crean sin clave: reciben un enlace de activación de la consola."""

    permission_classes = [IsStaff, IsOwner]
    serializer_class = StaffSerializer
    queryset = User.objects.filter(platform_role__isnull=False).select_related('staff_mfa').order_by('email')
    pagination_class = None
    http_method_names = ['get', 'post', 'patch', 'head', 'options']

    @extend_schema(tags=['backoffice'])
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        with transaction.atomic():
            user = User(username=services._username(data['email']), email=data['email'],
                        first_name=data.get('first_name', ''), last_name=data.get('last_name', ''),
                        platform_role=data['platform_role'], is_active=data.get('is_active', True))
            user.set_unusable_password()
            user.save()
            audit.record(audit.STAFF_CREATE, actor=request.user, request=request, target=user,
                         changes={'email': user.email, 'platform_role': user.platform_role})
        link = activation_link(user)
        return Response({**StaffSerializer(user).data, 'activation_link': link,
                         'expires_at': expires_at(link.rsplit('.', 1)[-1])}, status=status.HTTP_201_CREATED)

    @extend_schema(tags=['backoffice'])
    def partial_update(self, request, *args, **kwargs):
        staff = self.get_object()
        serializer = self.get_serializer(staff, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if staff.pk == request.user.pk and ('platform_role' in data or data.get('is_active') is False):
            raise ValidationError({'detail': "No puedes cambiar tu propio rol ni desactivar tu cuenta."})
        demoting = staff.platform_role == PlatformRole.OWNER and (
            data.get('platform_role', PlatformRole.OWNER) != PlatformRole.OWNER or data.get('is_active') is False)
        if demoting and not User.objects.filter(platform_role=PlatformRole.OWNER, is_active=True).exclude(pk=staff.pk).exists():
            raise ValidationError({'detail': "Debe quedar al menos un Owner activo."})
        before = {field: getattr(staff, field) for field in data}
        with transaction.atomic():
            serializer.save()
            changes = {f: {'before': before[f], 'after': getattr(staff, f)} for f in data if before[f] != getattr(staff, f)}
            audit.record('staff.update', actor=request.user, request=request, target=staff, changes=changes)
        return Response(StaffSerializer(staff).data)

    @extend_schema(tags=['backoffice'], request=ReasonSerializer)
    @action(detail=True, methods=['post'], url_path='reset-mfa')
    def reset_mfa(self, request, pk=None):
        staff = self.get_object()
        data = ReasonSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        with transaction.atomic():
            removed = mfa.reset(staff)
            audit.record(audit.STAFF_RESET_MFA, actor=request.user, request=request, target=staff,
                         reason=data.validated_data['reason'], changes={'had_mfa': removed})
        return Response(StaffSerializer(staff).data)


# ── Resumen ──

def _org_ref(organization, context):
    subscription = organization.subscription_or_none
    return {'id': organization.id, 'display_name': organization.display_name, 'kind': organization.kind,
            'rut': rut_for(organization, context), 'plan': subscription.plan.name if subscription else None}


# Orden de "Requieren atención": primero lo que bloquea a la corredora, después lo que se acerca a un límite.
ATTENTION_PRIORITY = {'trial_expired': 0, 'past_due': 0, 'suspended': 0, 'trial_ending': 1, 'property_limit': 2,
                      'user_limit': 2, 'inactive': 3}


class SummaryView(ConsoleView, APIView):
    """
    Indicadores del Resumen (plan, 3.1; anexos/mockup/consola/resumen.html): corredoras por tipo y estado,
    ingreso mensual recurrente en UF (al día, morosas y en prueba), lo que requiere atención, uso total,
    suscripciones por plan y la actividad reciente. Solo lee suscripciones, planes, OrganizationUsage y
    la auditoría: nunca la cartera.
    """

    @extend_schema(tags=['backoffice'], responses=OpenApiTypes.OBJECT)
    def get(self, request):
        today = timezone.localdate()
        now = timezone.now()
        context = {'request': request}
        by_status, by_kind, mrr = {}, {}, {'active': 0, 'past_due': 0, 'trial': 0}
        attention, totals, cancelled = [], {'properties': 0, 'users': 0}, 0
        for org in Organization.objects.select_related('subscription__plan', 'usage').order_by('display_name'):
            subscription = org.subscription_or_none
            status_ = subscription.effective_status(today) if subscription else 'none'
            by_status[status_] = by_status.get(status_, 0) + 1
            if status_ == SubscriptionStatus.CANCELLED:
                cancelled += 1
                continue
            by_kind[org.kind] = by_kind.get(org.kind, 0) + 1
            if status_ in mrr:
                mrr[status_] += subscription.plan.price_uf

            def flag(kind, **detail):
                attention.append({'organization': _org_ref(org, context), 'kind': kind, **detail})

            if status_ == SubscriptionStatus.TRIAL and subscription.trial_ends_at <= today + timedelta(days=7):
                flag('trial_ending', date=subscription.trial_ends_at)
            elif status_ == 'trial_expired':
                flag('trial_expired', date=subscription.trial_ends_at)
            elif status_ in (SubscriptionStatus.PAST_DUE, SubscriptionStatus.SUSPENDED):
                flag(status_, date=timezone.localdate(subscription.status_changed_at) if subscription.status_changed_at else None)
            try:
                usage = org.usage
            except Organization.usage.RelatedObjectDoesNotExist:
                continue
            totals['properties'] += usage.active_properties
            totals['users'] += usage.users
            limit = org.property_limit
            if limit and usage.active_properties >= limit * 0.9:
                flag('property_limit', used=usage.active_properties, limit=limit, full=usage.active_properties >= limit)
            user_limit = org.user_limit
            if not org.is_natural and user_limit and usage.users >= user_limit:
                flag('user_limit', used=usage.users, limit=user_limit)
            if usage.last_activity is None or usage.last_activity < now - timedelta(days=30):
                flag('inactive', date=usage.last_activity)
        attention.sort(key=lambda item: ATTENTION_PRIORITY[item['kind']])
        month_start = today.replace(day=1)
        new = Organization.objects.filter(created_at__date__gte=month_start).order_by('created_at')
        plans = Plan.objects.annotate(
            active=Count('subscriptions', filter=~Q(subscriptions__status=SubscriptionStatus.CANCELLED)),
        ).order_by('organization_kind', 'price_uf', 'name')
        recent = AuditEntry.objects.select_related('actor', 'organization')[:8]
        return Response({
            'today': today,
            'organizations': {'total': sum(by_kind.values()), 'by_kind': by_kind, 'by_status': by_status,
                              'cancelled': cancelled},
            # Ingreso mensual recurrente: el de las corredoras al día; las morosas y en prueba, aparte.
            'mrr_uf': {key: str(value) for key, value in mrr.items()},
            'new_this_month': [{'id': o.id, 'display_name': o.display_name} for o in new],
            'totals': totals,
            'by_plan': [{'id': p.id, 'name': p.name, 'is_offered': p.is_offered, 'subscriptions': p.active} for p in plans],
            'attention': attention,
            'recent_activity': AuditEntrySerializer(recent, many=True).data,
        })


@extend_schema(tags=['backoffice'], responses=OpenApiTypes.OBJECT)
class RegionsView(ConsoleView, APIView):
    """Regiones con sus comunas, para el domicilio en el alta y la edición (los catálogos de la app no
    aceptan el token de la consola)."""

    filter_backends = []

    def get(self, request):
        regions = Region.objects.prefetch_related('towns').order_by('id')
        return Response([
            {'id': region.id, 'name': region.name,
             'towns': [{'id': town.id, 'name': town.name} for town in sorted(region.towns.all(), key=lambda t: t.name)]}
            for region in regions
        ])
