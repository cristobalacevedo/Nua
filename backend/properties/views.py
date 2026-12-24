from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.filters import SearchFilter
from core.models import Region, Town
from core.public_ids import get_by_public_id, parse_public_id, public_id
from core.viewsets import CatalogViewSet, ProtectedDestroyMixin
from organizations.scoping import (
    OrganizationFilterBackend, OrganizationScopedMixin, filter_by_agent, organization_id_of, sees_all_properties,
)
from people.models import Person
from organizations.models import Organization
from organizations.plans import check_property_quota
from rest_framework.exceptions import PermissionDenied, ValidationError
from .filters import PaymentFilter, RentalFilter
from .models import Property, PropertyType, Rental, RentalStatus, PropertyImage, Payment, Expense, RiskAssessment
from .serializers import (
    PropertySerializer, PropertyTypeSerializer, RentalSerializer, PropertyImageSerializer,
    PaymentSerializer, ExpenseSerializer, HistoryEventSerializer
)
from django.db import transaction
from django.db.models import Count, OuterRef, Prefetch, Q, Subquery, Sum
from django.db.models.functions import Coalesce
from rest_framework import filters
from django.utils import timezone
from datetime import timedelta
from dateutil.relativedelta import relativedelta
from simple_history.utils import bulk_create_with_history
from core.dates import month_bounds, month_name_es, month_short_es
from drf_spectacular.utils import extend_schema
from core.uf_utils import get_cached_uf_value
from documents.services import issue_receipt, settled_message, settlement_of, void_receipt
from documents.views import PDF_RESPONSE, pdf_response

from .dashboard import month_movements, month_receivables, pending_items
from .history import rental_history
from .uf_canon import new_installments, refresh_uf_amounts

CASHFLOW_MONTHS = 12

# Todos los listados paginados llevan un orden total (con id como desempate). Sin él,
# PostgreSQL no garantiza el orden entre consultas y la paginación repite u omite filas.
# Todos los ViewSets de la cartera usan OrganizationScopedMixin: solo ven la corredora del usuario.

class ExpenseViewSet(OrganizationScopedMixin, viewsets.ModelViewSet):
    queryset = (Expense.objects.all().select_related('property__town', 'property__landlord')
                .order_by('-date', '-id'))
    serializer_class = ExpenseSerializer
    # B6: rango de fechas (?date__gte=&date__lte=) además de propiedad y categoría. Los agregados
    # por categoría y por propiedad se calculan en el cliente mientras el volumen sea bajo.
    filterset_fields = {'property': ['exact'], 'category': ['exact'], 'date': ['exact', 'gte', 'lte', 'lt']}

    # Lo que la liquidación del propietario ya rindió (RF08): no cambia mientras siga vigente.
    SETTLED_FIELDS = ('property', 'amount', 'date', 'category', 'description')

    @staticmethod
    def _check_not_settled(expense):
        settlement = settlement_of(expense)
        if settlement is not None:
            raise ValidationError({'detail': settled_message('Este gasto', settlement)})

    def perform_update(self, serializer):
        if any(name in serializer.validated_data and serializer.validated_data[name] != getattr(serializer.instance, name)
               for name in self.SETTLED_FIELDS):
            self._check_not_settled(serializer.instance)
        super().perform_update(serializer)

    def perform_destroy(self, instance):
        self._check_not_settled(instance)
        super().perform_destroy(instance)

class DashboardViewSet(OrganizationScopedMixin, viewsets.ViewSet):
    """
    Estadísticas del Resumen: solo lo que el usuario ve (todas las consultas pasan por self.scope).
    Con ?agent=<id público>, quien ve toda la cartera mira solo lo que está a cargo de ese corredor (plan, 4.5).
    """
    pagination_class = None
    agent = None

    def scope(self, queryset):
        queryset = super().scope(queryset)
        return filter_by_agent(queryset, self.agent) if self.agent is not None else queryset

    def _agent_from_params(self, request):
        from django.contrib.auth import get_user_model

        value = request.query_params.get('agent')
        if not value or not sees_all_properties(request.user):
            return None
        agent = get_by_public_id(get_user_model().objects.filter(organization_id=request.user.organization_id), value)
        if agent is None:
            raise ValidationError({'agent': 'No encontramos a esa persona en tu corredora.'})
        return agent

    def list(self, request):
        from django.db.models import Count, Q, Sum
        from django.db.models.functions import TruncMonth

        # "Hoy" en la zona horaria del usuario, que se activa al autenticar
        # (accounts/timezones.py). Define el mes en curso y qué cuotas están vencidas.
        today = timezone.localdate()
        month_start, next_month_start = month_bounds(today)
        self.agent = self._agent_from_params(request)
        # Las archivadas no son parte de la cartera que se administra (plan, sección 4.6).
        properties = self.scope(Property.objects.filter(archived_at__isnull=True))
        persons = self.scope(Person.objects.all())
        payments = self.scope(Payment.objects.all())

        def amount_sum(queryset, *fields):
            totals = queryset.aggregate(**{field: Sum(field) for field in ('amount', *fields)})
            return sum(total or 0 for total in totals.values())

        # 1. Total KPI Cards
        total_properties = properties.count()
        rented_properties = properties.filter(available=False).count()
        total_tenants = persons.filter(type='tenant').count()

        # 2. KPIs financieros del mes en curso, sobre las cuotas que vencen este mes.
        unpaid, paid_q = Q(payment_date__isnull=True), Q(payment_date__isnull=False)
        due_this_month = payments.in_force().filter(due_date__gte=month_start, due_date__lt=next_month_start)
        month = due_this_month.aggregate(
            expected=Sum('amount'),
            paid=Sum('amount', filter=paid_q),
            pending=Sum('amount', filter=unpaid & Q(due_date__gte=today)),
            overdue=Sum('amount', filter=unpaid & Q(due_date__lt=today)),
            paid_count=Count('id', filter=paid_q),
            pending_count=Count('id', filter=unpaid & Q(due_date__gte=today)),
            overdue_count=Count('id', filter=unpaid & Q(due_date__lt=today)),
        )
        total_expected = month['expected'] or 0
        # Cobrado de lo que vence este mes: la tasa de cobranza queda entre 0 y 100 %.
        # (Antes se comparaba todo lo pagado en el mes, incluidas cuotas atrasadas de meses
        # anteriores, contra lo que vence en el mes, y la tasa podía superar el 100 %.)
        total_collected = month['paid'] or 0
        # Caja del mes: todo lo que entró este mes, también cuotas atrasadas de otros meses y las multas.
        cash_received = amount_sum(payments.filter(payment_date__gte=month_start,
                                                   payment_date__lt=next_month_start), 'late_fee')

        # 3. Flujo de caja de los últimos 12 meses: esperado por vencimiento, cobrado por fecha de
        # pago. Dos consultas agrupadas por mes en vez de dos por mes.
        first_month = month_start - relativedelta(months=CASHFLOW_MONTHS - 1)

        def by_month(date_field):
            rows = (payments.in_force()
                    .filter(**{f'{date_field}__gte': first_month, f'{date_field}__lt': next_month_start})
                    .annotate(month=TruncMonth(date_field)).values('month')
                    .annotate(total=Sum('amount')).values_list('month', 'total'))
            return {month.strftime('%Y-%m'): total for month, total in rows}

        expected_by_month, collected_by_month = by_month('due_date'), by_month('payment_date')
        cashflow_data = []
        for i in range(CASHFLOW_MONTHS):
            start = first_month + relativedelta(months=i)
            period = start.strftime('%Y-%m')
            cashflow_data.append({
                'period': period,
                'month': month_short_es(start.month),
                'expected': expected_by_month.get(period, 0),
                'collected': collected_by_month.get(period, 0),
            })

        # 4. Occupancy Pie Chart
        occupancy_data = [
            {'name': 'Arrendadas', 'value': rented_properties},
            {'name': 'Disponibles', 'value': total_properties - rented_properties}
        ]

        # 5. Estado de las cuotas del mes, con cantidad y monto de cada grupo.
        payment_status_data = [
            {'name': 'Pagados', 'value': month['paid_count'], 'amount': month['paid'] or 0},
            {'name': 'Pendientes', 'value': month['pending_count'], 'amount': month['pending'] or 0},
            {'name': 'Vencidos', 'value': month['overdue_count'], 'amount': month['overdue'] or 0},
        ]

        # 6. Real Collection Alert Data
        unpaid_qs = payments.in_force().filter(payment_date__isnull=True).select_related('rental__tenant', 'rental__property').order_by('due_date')
        overdue_qs = unpaid_qs.filter(due_date__lt=today)
        overdue_count = overdue_qs.count()
        overdue_sum = amount_sum(overdue_qs)

        due_soon_qs = unpaid_qs.filter(due_date__gte=today, due_date__lte=today + relativedelta(days=30))
        due_soon_count = due_soon_qs.count()
        due_soon_sum = amount_sum(due_soon_qs)

        next_unpaid = unpaid_qs.first()

        if overdue_count > 0:
            collection_alert = {
                'type': 'warning',
                'title': 'Recordatorio de Cobranza',
                'count': overdue_count,
                'amount': overdue_sum,
                'message': f"Existen {overdue_count} {'cuota vencida' if overdue_count == 1 else 'cuotas vencidas'}. Total por regularizar: ${overdue_sum:,.0f} CLP.".replace(',', '.'),
                'next_due_date': next_unpaid.due_date.strftime('%d/%m/%Y') if next_unpaid else None,
                'has_issues': True,
            }
        elif due_soon_count > 0:
            collection_alert = {
                'type': 'warning',
                'title': 'Recordatorio de Cobranza',
                'count': due_soon_count,
                'amount': due_soon_sum,
                # La ventana es de 30 días desde hoy, no el mes calendario.
                'message': f"Existen {due_soon_count} {'cuota que vence' if due_soon_count == 1 else 'cuotas que vencen'} en los próximos 30 días. Total por recaudar: ${due_soon_sum:,.0f} CLP.".replace(',', '.'),
                'next_due_date': next_unpaid.due_date.strftime('%d/%m/%Y') if next_unpaid else None,
                'has_issues': True,
            }
        elif next_unpaid:
            tenant_name = getattr(next_unpaid.rental.tenant, 'name', str(next_unpaid.rental.tenant))
            collection_alert = {
                'type': 'info',
                'title': 'Cobranza al Día',
                'count': 1,
                'amount': next_unpaid.amount,
                'message': f"Cobranzas al día para el periodo actual. Próxima cuota de {tenant_name} vence el {next_unpaid.due_date.strftime('%d/%m/%Y')} por ${next_unpaid.amount:,.0f} CLP.".replace(',', '.'),
                'next_due_date': next_unpaid.due_date.strftime('%d/%m/%Y'),
                'has_issues': False,
            }
        else:
            collection_alert = {
                'type': 'success',
                'title': 'Cobranzas al Día',
                'count': 0,
                'amount': 0,
                'message': 'No existen cuotas pendientes ni vencidas en la cartera.',
                'next_due_date': None,
                'has_issues': False,
            }

        return Response({
            'kpis': {
                'total_properties': total_properties,
                'rented_properties': rented_properties,
                'available_properties': total_properties - rented_properties,
                'occupancy_rate': round((rented_properties / total_properties * 100), 1) if total_properties > 0 else 0,
                'total_tenants': total_tenants,
                'total_landlords': persons.filter(type='landlord').count(),
                'monthly_collection_rate': round((total_collected / total_expected * 100), 1) if total_expected > 0 else 0,
                'total_collected': total_collected,
                'total_expected': total_expected,
                'cash_received': cash_received,
                # De mindicador.cl con caché diaria; None si la API no respondió.
                'uf_value': get_cached_uf_value(today),
            },
            'cashflow_chart': cashflow_data,
            'occupancy_chart': occupancy_data,
            'payment_status_chart': payment_status_data,
            'collection_alert': collection_alert,
            # Resumen del Libro: cuotas del mes sin pagar, pendientes y movimientos del mes.
            'receivables': month_receivables(self.scope, today, month_start, next_month_start),
            'pending': pending_items(self.scope, today, month_start),
            'movements': month_movements(self.scope, month_start, next_month_start),
            'agent': public_id(self.agent),
            # Con qué "hoy" y en qué zona horaria se calcularon los datos.
            'today': today.isoformat(),
            'timezone': timezone.get_current_timezone_name(),
        })


class PaymentViewSet(OrganizationScopedMixin, ProtectedDestroyMixin, viewsets.ModelViewSet):
    # Número de la cuota dentro de su contrato (1, 2, …): cuántas vencen antes, más uno.
    _earlier = (Payment.objects.filter(rental=OuterRef('rental'), due_date__lt=OuterRef('due_date'))
                .order_by().values('rental').annotate(n=Count('id')).values('n'))
    queryset = (Payment.objects.all()
                .select_related('rental', 'rental__tenant', 'rental__property', 'rental__property__town')
                .annotate(installment_number=Coalesce(Subquery(_earlier), 0) + 1)
                .order_by('due_date', 'rental__property__street_name', 'id'))
    serializer_class = PaymentSerializer
    filterset_class = PaymentFilter
    protected_error_message = "No se puede eliminar un pago que ya fue registrado como cobrado."

    # Lo que dice el comprobante: si cambia, el anterior se anula y se emite otro (RF08, documents/services.py).
    RECEIPT_FIELDS = ('payment_date', 'payment_method', 'amount', 'late_fee', 'late_fee_waived')

    def perform_update(self, serializer):
        with transaction.atomic():
            before = Payment.objects.select_for_update().get(pk=serializer.instance.pk)
            data = serializer.validated_data
            if (('payment_date' in data and data['payment_date'] != before.payment_date)
                    or (before.payment_date and 'charge_late_fee' in data)):
                settlement = settlement_of(before)
                if settlement is not None:
                    raise ValidationError({'detail': settled_message('Esta cuota', settlement)})
            payment = serializer.save()
            changed = any(getattr(payment, field) != getattr(before, field) for field in self.RECEIPT_FIELDS)
            if before.payment_date is not None and changed:
                void_receipt(before, self.request.user, 'Se corrigió el registro del pago.' if payment.payment_date
                             else 'Se anuló el registro del pago.')
            if payment.payment_date is not None and changed:
                issue_receipt(payment, self.request.user)

    @extend_schema(responses=PDF_RESPONSE)
    @action(detail=True, methods=['get'])
    def receipt(self, request, **kwargs):
        """El comprobante en PDF de una cuota pagada. El de un pago anterior a los comprobantes se emite al pedirlo."""
        payment = self.get_object()
        if payment.payment_date is None:
            raise ValidationError({'detail': 'Esta cuota no tiene un pago registrado.'})
        return pdf_response(issue_receipt(payment, request.user))

class PropertyImageViewSet(OrganizationScopedMixin, viewsets.ModelViewSet):
    queryset = PropertyImage.objects.select_related('property').order_by('-is_main', 'id')
    serializer_class = PropertyImageSerializer

class PropertyTypeViewSet(OrganizationScopedMixin, CatalogViewSet):
    """
    Tipos de propiedad: los globales de Nua (sin corredora, solo lectura aquí) más los propios de la
    corredora, que su titular o un administrador crea y elimina. `properties_count` cuenta solo las
    propiedades de la corredora, también en los tipos globales.
    """
    queryset = PropertyType.objects.order_by('name', 'id')
    serializer_class = PropertyTypeSerializer
    protected_error_message = "No se puede eliminar el tipo de propiedad porque hay propiedades que lo usan."

    def get_queryset(self):
        queryset = super().get_queryset().annotate(
            properties_count=Count('property', filter=Q(property__organization_id=organization_id_of(self.request), property__deleted_at__isnull=True)))
        if self.request.method not in ('GET', 'HEAD', 'OPTIONS'):
            # Los globales no se editan ni se borran desde la corredora: para ella no existen (404).
            queryset = queryset.filter(organization__isnull=False)
        return queryset


class PropertyViewSet(OrganizationScopedMixin, ProtectedDestroyMixin, viewsets.ModelViewSet):
    # Los contratos vienen precargados (con su arrendatario) para el contrato vigente de la ficha y
    # la lista, y se anota cuántos tiene: sin ellos se puede eliminar la propiedad (B4).
    queryset = (Property.objects.all().select_related('town', 'property_type', 'landlord', 'town__region', 'agent',
                                                   'created_by', 'updated_by')
                .prefetch_related(Prefetch('rentals', queryset=Rental.objects.select_related('tenant')), 'images')
                .annotate(rentals_count=Count('rentals', filter=Q(rentals__deleted_at__isnull=True), distinct=True))
                .order_by('-created_at', '-id'))
    protected_error_message = "No se puede eliminar la propiedad porque tiene contratos de arriendo asociados."
    serializer_class = PropertySerializer
    filter_backends = [OrganizationFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    # ?agent=ID (corredor a cargo) y ?agent__isnull=true (sin corredor a cargo), plan 4.5.
    filterset_fields = {
        'town': ['exact'],
        'town__region': ['exact'],
        'property_type': ['exact'],
        'landlord': ['exact'],
        'available': ['exact'],
        'active': ['exact'],
        'agent': ['exact', 'isnull'],
    }

    def get_queryset(self):
        queryset = super().get_queryset()
        # La lista no trae las archivadas (plan, sección 4.6); ?archived=true trae solo esas. La ficha
        # (detalle) sí abre una archivada.
        if self.action == 'list':
            archived = self.request.query_params.get('archived') in ('true', 'True', '1')
            queryset = queryset.filter(archived_at__isnull=not archived)
        return queryset

    def perform_create(self, serializer):
        # El cupo de propiedades del plan se revisa con la corredora bloqueada: dos altas a la vez no
        # lo pasan. Las archivadas no cuentan.
        with transaction.atomic():
            organization = Organization.objects.select_for_update().get(pk=self.request.user.organization_id)
            check_property_quota(organization)
            super().perform_create(serializer)

    @action(detail=True, methods=['post'])
    def archive(self, request, **kwargs):
        """
        Archiva una propiedad (POST {reason?}): sale de las listas, deja de contar para el límite del
        plan y no admite contratos ni ediciones; conserva su historial. No se archiva con un contrato
        vigente, por terminar o por comenzar (plan, sección 4.6).
        """
        prop = self.get_object()
        if prop.is_archived:
            raise ValidationError({'detail': 'La propiedad ya está archivada.'})
        rental = prop.rentals.filter(active=True).order_by('-end_date').first()
        if rental is not None:
            raise ValidationError({'detail': (
                "No se puede archivar: tiene un contrato activo"
                f"{f' hasta el {rental.end_date.day} de {month_name_es(rental.end_date.month)} de {rental.end_date.year}' if rental.end_date else ''}"
                ". Finalízalo primero."
            )})
        reason = str(request.data.get('reason') or '').strip()[:255]
        prop.archived_at = timezone.now()
        prop.archive_reason = reason
        prop.updated_by = request.user
        prop.save(update_fields=['archived_at', 'archive_reason', 'updated_by', 'updated_at'])
        return Response(self.get_serializer(self.get_queryset().get(pk=prop.pk)).data)

    @action(detail=True, methods=['post'])
    def unarchive(self, request, **kwargs):
        """Desarchiva una propiedad si el cupo del plan lo permite."""
        prop = self.get_object()
        if not prop.is_archived:
            raise ValidationError({'detail': 'La propiedad no está archivada.'})
        with transaction.atomic():
            organization = Organization.objects.select_for_update().get(pk=request.user.organization_id)
            check_property_quota(organization)
            prop.archived_at = None
            prop.archive_reason = ''
            prop.updated_by = request.user
            prop.save(update_fields=['archived_at', 'archive_reason', 'updated_by', 'updated_at'])
        return Response(self.get_serializer(self.get_queryset().get(pk=prop.pk)).data)

    @action(detail=False, methods=['post'], url_path='assign-agent')
    def assign_agent(self, request):
        """
        Reasigna el corredor a cargo de varias propiedades (POST {properties: [ids], agent: id}, con los
        identificadores públicos). Solo el titular, los administradores y los supervisores de una
        persona jurídica (plan, sección 4.5).
        """
        from accounts.permissions import can_assign_agents
        from django.contrib.auth import get_user_model

        if not can_assign_agents(request.user):
            raise PermissionDenied("Solo el titular, un administrador o un supervisor reasignan propiedades.")
        ids = request.data.get('properties') or []
        if not isinstance(ids, list) or not ids:
            raise ValidationError({'properties': 'Elige al menos una propiedad.'})
        agent = get_by_public_id(get_user_model().objects.filter(organization_id=request.user.organization_id,
                                                                 is_active=True).exclude(role='GUEST'),
                                 request.data.get('agent'))
        if agent is None:
            raise ValidationError({'agent': 'Elige a alguien del equipo con cuenta activa (no un invitado).'})
        public_ids = {parse_public_id(value) for value in ids}
        if None in public_ids:
            raise ValidationError({'properties': 'Alguna propiedad no existe.'})
        properties = list(self.scope(Property.objects.filter(public_id__in=public_ids)))
        if len(properties) != len(public_ids):
            raise ValidationError({'properties': 'Alguna propiedad no existe.'})
        if any(prop.is_archived for prop in properties):
            raise ValidationError({'properties': 'Alguna propiedad está archivada: desarchívala para reasignarla.'})
        with transaction.atomic():
            for prop in properties:
                prop.agent = agent
                prop.save(update_fields=['agent', 'updated_at'])
        return Response({'updated': len(properties), 'agent': public_id(agent)})
    search_fields = ['street_name', 'num1', 'num2', 'town__name', 'landlord__name', 'landlord__surname', 'rol_sii']
    ordering_fields = ['price_clp', 'size', 'created_at', 'street_name', 'available_since']

    @action(detail=False, methods=['get'])
    def summary(self, request):
        """
        Cantidad de propiedades de la cartera (sin las archivadas, que van aparte), arrendadas y
        disponibles (B4), con ?search=, ?property_type= y ?agent= (no ?available= ni ?agent__isnull=,
        que es lo que se cuenta). También cuenta los propietarios y cuál propiedad lleva más tiempo
        disponible. No suma el valor de las propiedades: el total de la cartera no le dice nada a la
        corredora y se quitó de Propiedades (2026-11-25).
        """
        scoped = self.scope(Property.objects.all())
        queryset = SearchFilter().filter_queryset(request, scoped.filter(archived_at__isnull=True), self)
        archived = SearchFilter().filter_queryset(request, scoped.filter(archived_at__isnull=False), self)
        property_type = request.query_params.get('property_type')
        if property_type:
            property_type = parse_public_id(property_type)
            if property_type is None:
                raise ValidationError({'property_type': 'El tipo de propiedad no es válido.'})
            queryset = queryset.filter(property_type__public_id=property_type)
            archived = archived.filter(property_type__public_id=property_type)
        agent = request.query_params.get('agent')
        if agent:
            agent = parse_public_id(agent)
            if agent is None:
                raise ValidationError({'agent': 'El corredor no es válido.'})
            queryset = queryset.filter(agent__public_id=agent)
            archived = archived.filter(agent__public_id=agent)
        today = timezone.localdate()

        def totals(qs):
            return {'count': qs.count()}

        available = queryset.filter(available=True)
        oldest = available.exclude(available_since=None).order_by('available_since', 'id').first()
        return Response({
            'all': totals(queryset),
            'rented': totals(queryset.filter(available=False)),
            'available': totals(available),
            # Sin corredor a cargo: con el modo "solo las propias" solo las ven quienes ven todo.
            'unassigned': totals(queryset.filter(agent__isnull=True)),
            # Archivadas (no están en las demás cifras ni cuentan para el límite del plan).
            'archived': totals(archived),
            'landlords': queryset.values('landlord').distinct().count(),
            'oldest_available': {
                'id': public_id(oldest),
                'address': f"{oldest.street_name} {oldest.num1}".strip(),
                'available_since': oldest.available_since.isoformat(),
                'days': (today - oldest.available_since).days,
            } if oldest else None,
        })


    @action(detail=False, methods=['get'])
    def filters(self, request):
        prop_qs = self.scope(Property.objects.filter(active=True, archived_at__isnull=True))
        town_ids = prop_qs.values_list('town_id', flat=True).distinct()
        type_ids = prop_qs.values_list('property_type_id', flat=True).distinct()
        landlord_ids = prop_qs.values_list('landlord_id', flat=True).distinct()
        regions_qs = Region.objects.filter(towns__id__in=town_ids).distinct()
        regions = [{'id': r.id, 'name': r.name} for r in regions_qs]
        towns_qs = Town.objects.filter(id__in=town_ids).select_related('region')
        towns = []
        for t in towns_qs:
            town_data = {'id': t.id, 'name': t.name}
            if t.region:
                town_data['region'] = {'id': t.region.id, 'name': t.region.name}
            towns.append(town_data)
        types_qs = PropertyType.objects.filter(id__in=type_ids)
        types = [{'id': public_id(t), 'name': t.name} for t in types_qs]
        landlords_qs = Person.objects.filter(id__in=landlord_ids)
        landlords = [{'id': public_id(p), 'full_name': f"{p.name} {p.surname}".strip() or p.name} for p in landlords_qs]
        return Response({'regions': regions, 'towns': towns, 'property_types': types, 'landlords': landlords})



class RentalViewSet(OrganizationScopedMixin, ProtectedDestroyMixin, viewsets.ModelViewSet):
    # Más recientes primero salvo ?ordering= (p. ej. end_date para los que terminan pronto).
    # Las cuotas vienen precargadas y ordenadas: el serializer arma con ellas el resumen y la grilla.
    queryset = (Rental.objects.all().select_related('property', 'tenant', 'property__town', 'property__landlord',
                                                 'created_by', 'updated_by')
                .prefetch_related(Prefetch('payments', queryset=Payment.objects.order_by('due_date', 'id')))
                .order_by('-created_at', '-id'))
    serializer_class = RentalSerializer
    filter_backends = [OrganizationFilterBackend, SearchFilter, filters.OrderingFilter]
    filterset_class = RentalFilter
    search_fields = ['property__street_name', 'property__num1', 'property__town__name',
                     'tenant__name', 'tenant__surname', 'tenant__rut']
    ordering_fields = ['created_at', 'start_date', 'end_date', 'ended_on', 'price_clp', 'property__street_name']
    protected_error_message = (
        "No se puede eliminar el contrato porque tiene pagos registrados. "
        "Finalízalo en vez de eliminarlo para conservar el historial de pagos."
    )

    @action(detail=False, methods=['get'])
    def summary(self, request):
        """
        Cantidad y suma mensual de los contratos por estado, para los filtros y el total de Arriendos.
        Respeta ?search= (no los filtros de estado, que son justamente lo que se cuenta).
        """
        queryset = SearchFilter().filter_queryset(request, self.scope(Rental.objects.all()), self)
        today = timezone.localdate()

        def totals(qs):
            return qs.aggregate(count=Count('id'), monthly=Sum('price_clp', default=0))

        upcoming = queryset.with_status(RentalStatus.UPCOMING, today)
        next_start = upcoming.order_by('start_date').values_list('start_date', flat=True).first()
        return Response({
            'active': totals(queryset.filter(active=True)),
            'ending': totals(queryset.with_status(RentalStatus.ENDING, today)),
            'upcoming': {**totals(upcoming), 'next_start': next_start.isoformat() if next_start else None},
            'ended': totals(queryset.filter(active=False)),
            'all': totals(queryset),
        })

    @extend_schema(responses=HistoryEventSerializer(many=True))
    @action(detail=True, methods=['get'], pagination_class=None)
    def history(self, request, **kwargs):
        """Qué pasó con el contrato y sus cuotas, cuándo y quién lo hizo, del hecho más reciente al primero (RF11)."""
        return Response(HistoryEventSerializer(rental_history(self.get_object()), many=True).data)

    @staticmethod
    def _lock_property(property_id):
        # Bloquea la fila de la propiedad hasta el fin de la transacción: dos solicitudes
        # simultáneas sobre la misma propiedad se ejecutan una después de la otra.
        return Property.objects.select_for_update().get(pk=property_id)

    @staticmethod
    def _other_active_rentals(property_obj, exclude_pk=None):
        return Rental.objects.filter(property=property_obj, active=True).exclude(pk=exclude_pk)

    def perform_create(self, serializer):
        with transaction.atomic():
            property_obj = self._lock_property(serializer.validated_data['property'].pk)
            # La validación del serializer corrió sin el bloqueo; se repite con la fila bloqueada.
            if (not property_obj.active or not property_obj.available
                    or self._other_active_rentals(property_obj).exists()):
                raise ValidationError({
                    'property': 'Esta propiedad ya se encuentra arrendada y no está disponible.'
                })

            # Un contrato nuevo siempre parte activo (con form-data, DRF lee un booleano
            # ausente como False y el contrato quedaba inactivo con la propiedad bloqueada).
            rental = serializer.save(active=True, organization_id=organization_id_of(self.request),
                                     created_by=self.request.user)
            # Con su versión inicial en el historial (RF11), que bulk_create por sí solo no deja.
            bulk_create_with_history(new_installments(rental, timezone.localdate()), Payment)
            property_obj.mark_available(False)
            property_obj.save()

            # B7: la última evaluación de riesgo del arrendatario que todavía no tiene contrato
            # (de los últimos 180 días) queda asociada a este contrato y aparece en su ficha.
            assessment = (RiskAssessment.objects
                          .filter(person=rental.tenant, rental__isnull=True,
                                  created_at__gte=timezone.now() - timedelta(days=180))
                          .order_by('-created_at').first())
            if assessment:
                assessment.rental = rental
                assessment.save(update_fields=['rental', 'updated_at'])

    def perform_update(self, serializer):
        # Las condiciones del contrato son inmutables (ver RentalSerializer); aquí solo
        # se gestiona el cambio de estado activo/finalizado y la disponibilidad de la propiedad.
        with transaction.atomic():
            property_obj = self._lock_property(serializer.instance.property_id)
            was_active = Rental.objects.select_for_update().get(pk=serializer.instance.pk).active
            will_be_active = serializer.validated_data.get('active', was_active)

            if will_be_active and not was_active and (
                not property_obj.active
                or self._other_active_rentals(property_obj, exclude_pk=serializer.instance.pk).exists()
            ):
                raise ValidationError({
                    'active': 'No se puede reactivar el contrato: la propiedad ya tiene otro contrato activo o está inactiva.'
                })

            # La fecha de finalización se fija al finalizar y se borra al reactivar: así las cuotas
            # que vencen después de la finalización quedan sin efecto y vuelven si se reactiva.
            if will_be_active != was_active:
                rental = serializer.save(ended_on=None if will_be_active else timezone.localdate())
            else:
                rental = serializer.save()
            if rental.active != was_active:
                if rental.active:
                    property_obj.mark_available(False)
                    # Las cuotas que estaban sin efecto vuelven: en un contrato en UF, con la UF al día.
                    refresh_uf_amounts(rental.organization_id, force=True)
                elif not self._other_active_rentals(property_obj, exclude_pk=rental.pk).exists():
                    property_obj.mark_available(True)
                property_obj.save()

    def perform_destroy(self, instance):
        with transaction.atomic():
            property_obj = self._lock_property(instance.property_id)
            was_active = instance.active
            # Si el contrato tiene pagos cobrados, el borrado lanza ProtectedError
            # (properties/signals.py), la transacción se revierte y la API responde 400.
            instance.delete()
            if was_active and not self._other_active_rentals(property_obj).exists():
                property_obj.mark_available(True)
                property_obj.save()
