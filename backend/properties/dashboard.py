"""
Datos del Resumen (DashboardViewSet): cuotas por cobrar del mes, pendientes y movimientos.

Todas las fechas usan el "hoy" de la zona del usuario (timezone.localdate()), que se activa al
autenticar. Las direcciones y nombres van ya armados para que el frontend no repita consultas, y
cada `id` / `rental_id` es el identificador público (core/public_ids.py).
Cada función recibe `scope` (DashboardViewSet.scope): solo consulta lo que el usuario ve, y con
?agent=, lo que está a cargo de ese corredor.
"""
from django.db.models import Count, OuterRef, Q, Subquery, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone

from core.public_ids import public_id
from .late_fees import accrued
from .models import Expense, Payment, Property, Rental, RentalStatus, RiskAssessment
from .refs import person_ref, property_ref

PENDING_LIMIT = 5
MOVEMENTS_LIMIT = 8


def month_receivables(scope, today, month_start, next_month_start):
    """Cuotas del mes sin pagar, de la que vence primero a la última."""
    # B7: nivel de la evaluación de riesgo del contrato o, si no tiene, la última del arrendatario.
    def latest(**lookup):
        return Subquery(RiskAssessment.objects.filter(**lookup).order_by('-created_at', '-id').values('level')[:1])

    risk_level = Coalesce(latest(rental=OuterRef('rental')), latest(person=OuterRef('rental__tenant')))
    queryset = (scope(Payment.objects.all()).in_force()
                .filter(due_date__gte=month_start, due_date__lt=next_month_start, payment_date__isnull=True)
                .select_related('rental__property__town', 'rental__tenant')
                .annotate(risk_level=risk_level)
                .order_by('due_date', 'id'))
    return [{
        'id': public_id(payment),
        'rental_id': public_id(payment.rental),
        'due_date': payment.due_date.isoformat(),
        'amount': payment.amount,
        'late_fee_due': accrued(payment, today),
        'estimated': payment.estimated,
        'overdue': payment.due_date < today,
        'property': property_ref(payment.rental.property),
        'tenant': person_ref(payment.rental.tenant),
        'risk_level': payment.risk_level,
    } for payment in queryset]


def _group(items, count=None):
    return {'count': len(items) if count is None else count, 'items': items[:PENDING_LIMIT]}


def pending_items(scope, today, month_start):
    """
    Lo que requiere una decisión: contratos que terminan en 30 días o menos (o que ya terminaron y
    siguen vigentes), propiedades disponibles y desde cuándo, cuotas atrasadas y contratos por comenzar.
    """
    rentals = scope(Rental.objects.all()).select_related('property__town', 'tenant')

    ending = [{
        'rental_id': public_id(rental),
        'end_date': rental.end_date.isoformat(),
        'property': property_ref(rental.property),
        'tenant': person_ref(rental.tenant),
    } for rental in rentals.with_status(RentalStatus.ENDING, today).order_by('end_date', 'id')]

    # Desde cuándo está disponible (B4: Property.available_since; si faltara, desde que se creó).
    properties = []
    for prop in scope(Property.objects.filter(active=True, available=True, archived_at__isnull=True)).select_related('town'):
        properties.append((prop.available_since or timezone.localdate(prop.created_at), prop.pk, prop))
    properties.sort(key=lambda item: item[:2])
    available = [{
        'property': property_ref(prop),
        'available_since': since.isoformat(),
        'days': max((today - since).days, 0),
    } for since, _, prop in properties]

    previous_months = Q(due_date__lt=month_start)
    totals = scope(Payment.objects.all()).in_force().filter(payment_date__isnull=True,
                                               due_date__lt=today).aggregate(
        n=Count('id'),
        total=Sum('amount', default=0),
        previous_n=Count('id', filter=previous_months),
        previous_total=Sum('amount', filter=previous_months, default=0),
    )
    overdue = {
        'count': totals['n'],
        'amount': totals['total'],
        'previous_months_count': totals['previous_n'],
        'previous_months_amount': totals['previous_total'],
    }

    first_amount = Payment.objects.filter(rental=OuterRef('pk')).order_by('due_date', 'id').values('amount')[:1]
    upcoming = [{
        'rental_id': public_id(rental),
        'start_date': rental.start_date.isoformat(),
        'first_amount': rental.first_amount,
        'property': property_ref(rental.property),
        'tenant': person_ref(rental.tenant),
    } for rental in (rentals.with_status(RentalStatus.UPCOMING, today)
                     .annotate(first_amount=Subquery(first_amount)).order_by('start_date', 'id'))]

    return {
        'ending_rentals': _group(ending),
        'available_properties': _group(available),
        'overdue': overdue,
        'upcoming_rentals': _group(upcoming),
    }


def month_movements(scope, month_start, next_month_start):
    """Pagos recibidos, gastos y contratos firmados este mes, del más reciente al más antiguo."""
    payments = (scope(Payment.objects.all()).filter(payment_date__gte=month_start, payment_date__lt=next_month_start)
                .select_related('rental__property__town', 'rental__tenant')
                .order_by('-payment_date', '-updated_at')[:MOVEMENTS_LIMIT])
    expenses = (scope(Expense.objects.all()).filter(date__gte=month_start, date__lt=next_month_start)
                .select_related('property__town').order_by('-date', '-created_at')[:MOVEMENTS_LIMIT])
    # `__date` convierte created_at a la zona activa del usuario antes de comparar.
    rentals = (scope(Rental.objects.all()).filter(created_at__date__gte=month_start, created_at__date__lt=next_month_start)
               .select_related('property__town', 'tenant').order_by('-created_at')[:MOVEMENTS_LIMIT])

    items = [(p.payment_date, p.updated_at, {
        'type': 'payment',
        'date': p.payment_date.isoformat(),
        'amount': p.amount + p.late_fee,  # lo que entró, con la multa
        'rental_id': public_id(p.rental),
        'payment_method': p.payment_method or '',
        'property': property_ref(p.rental.property),
        'tenant': person_ref(p.rental.tenant),
    }) for p in payments]
    items += [(e.date, e.created_at, {
        'type': 'expense',
        'date': e.date.isoformat(),
        'amount': e.amount,
        'description': e.description,
        'category': e.category,
        'property': property_ref(e.property),
    }) for e in expenses]
    items += [(timezone.localdate(r.created_at), r.created_at, {
        'type': 'rental',
        'date': timezone.localdate(r.created_at).isoformat(),
        'amount': None,
        'rental_id': public_id(r),
        'start_date': r.start_date.isoformat(),
        'duration_months': r.duration_months,
        'property': property_ref(r.property),
        'tenant': person_ref(r.tenant),
    }) for r in rentals]

    items.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [movement for _, _, movement in items[:MOVEMENTS_LIMIT]]
