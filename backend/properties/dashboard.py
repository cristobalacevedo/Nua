"""
Datos del Resumen (DashboardViewSet): cuotas por cobrar del mes, pendientes y movimientos.

Todas las fechas usan el "hoy" de la zona del usuario (timezone.localdate()), que se activa al
autenticar. Las direcciones y nombres van ya armados para que el frontend no repita consultas.
"""
from dateutil.relativedelta import relativedelta
from django.db.models import Count, OuterRef, Q, Subquery, Sum
from django.utils import timezone

from .models import Expense, Payment, Property, Rental

ENDING_WINDOW_DAYS = 30
PENDING_LIMIT = 5
MOVEMENTS_LIMIT = 8


def full_name(person):
    return f"{person.name} {person.surname}".strip()


def person_ref(person):
    return {'id': person.id, 'full_name': full_name(person)}


def property_ref(prop):
    """Calle y número por un lado; el depto u oficina (num2), si lo hay, aparte."""
    return {
        'id': prop.id,
        'address': f"{prop.street_name} {prop.num1}".strip(),
        'unit': prop.num2 or '',
        'town': prop.town.name if prop.town_id else '',
    }


def rental_end_date(rental):
    """Término del contrato: inicio + duración en meses (misma regla que el calendario de cuotas)."""
    return rental.start_date + relativedelta(months=rental.duration_months)


def month_receivables(today, month_start, next_month_start):
    """Cuotas del mes sin pagar, de la que vence primero a la última."""
    queryset = (Payment.objects
                .filter(due_date__gte=month_start, due_date__lt=next_month_start, payment_date__isnull=True)
                .select_related('rental__property__town', 'rental__tenant')
                .order_by('due_date', 'id'))
    return [{
        'id': payment.id,
        'rental_id': payment.rental_id,
        'due_date': payment.due_date.isoformat(),
        'amount': payment.amount,
        'overdue': payment.due_date < today,
        'property': property_ref(payment.rental.property),
        'tenant': person_ref(payment.rental.tenant),
    } for payment in queryset]


def _group(items, count=None):
    return {'count': len(items) if count is None else count, 'items': items[:PENDING_LIMIT]}


def pending_items(today, month_start):
    """
    Lo que requiere una decisión: contratos que terminan en 30 días o menos (o que ya terminaron y
    siguen vigentes), propiedades disponibles y desde cuándo, cuotas atrasadas y contratos por comenzar.
    """
    rentals = Rental.objects.filter(active=True).select_related('property__town', 'tenant')

    window_end = today + relativedelta(days=ENDING_WINDOW_DAYS)
    ending = []
    for rental in rentals.filter(start_date__lte=today):
        end_date = rental_end_date(rental)
        if end_date <= window_end:
            ending.append({
                'rental_id': rental.id,
                'end_date': end_date.isoformat(),
                'property': property_ref(rental.property),
                'tenant': person_ref(rental.tenant),
            })
    ending.sort(key=lambda item: item['end_date'])

    # Mientras no exista `available_since` (B4): la propiedad está disponible desde que se finalizó
    # su último contrato (las condiciones del contrato son inmutables, así que su última
    # modificación es la finalización) o, si nunca tuvo contrato, desde que se creó.
    last_finished = (Rental.objects.filter(property=OuterRef('pk'), active=False)
                     .order_by('-updated_at').values('updated_at')[:1])
    available = []
    for prop in (Property.objects.filter(active=True, available=True).select_related('town')
                 .annotate(last_finished_at=Subquery(last_finished))):
        since = timezone.localdate(prop.last_finished_at or prop.created_at)
        available.append({
            'property': property_ref(prop),
            'available_since': since.isoformat(),
            'days': max((today - since).days, 0),
        })
    available.sort(key=lambda item: (item['available_since'], item['property']['id']))

    previous_months = Q(due_date__lt=month_start)
    totals = Payment.objects.filter(payment_date__isnull=True, due_date__lt=today).aggregate(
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
        'rental_id': rental.id,
        'start_date': rental.start_date.isoformat(),
        'first_amount': rental.first_amount,
        'property': property_ref(rental.property),
        'tenant': person_ref(rental.tenant),
    } for rental in (rentals.filter(start_date__gt=today)
                     .annotate(first_amount=Subquery(first_amount)).order_by('start_date', 'id'))]

    return {
        'ending_rentals': _group(ending),
        'available_properties': _group(available),
        'overdue': overdue,
        'upcoming_rentals': _group(upcoming),
    }


def month_movements(month_start, next_month_start):
    """Pagos recibidos, gastos y contratos firmados este mes, del más reciente al más antiguo."""
    payments = (Payment.objects.filter(payment_date__gte=month_start, payment_date__lt=next_month_start)
                .select_related('rental__property__town', 'rental__tenant')
                .order_by('-payment_date', '-updated_at')[:MOVEMENTS_LIMIT])
    expenses = (Expense.objects.filter(date__gte=month_start, date__lt=next_month_start)
                .select_related('property__town').order_by('-date', '-created_at')[:MOVEMENTS_LIMIT])
    # `__date` convierte created_at a la zona activa del usuario antes de comparar.
    rentals = (Rental.objects.filter(created_at__date__gte=month_start, created_at__date__lt=next_month_start)
               .select_related('property__town', 'tenant').order_by('-created_at')[:MOVEMENTS_LIMIT])

    items = [(p.payment_date, p.updated_at, {
        'type': 'payment',
        'date': p.payment_date.isoformat(),
        'amount': p.amount,
        'rental_id': p.rental_id,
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
        'rental_id': r.id,
        'start_date': r.start_date.isoformat(),
        'duration_months': r.duration_months,
        'property': property_ref(r.property),
        'tenant': person_ref(r.tenant),
    }) for r in rentals]

    items.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [movement for _, _, movement in items[:MOVEMENTS_LIMIT]]
