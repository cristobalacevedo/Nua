import re
from datetime import date

import django_filters
from dateutil.relativedelta import relativedelta
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from organizations.scoping import OrganizationFilterSet
from .models import Payment, Rental, RentalStatus, voided_q

MONTH_RE = re.compile(r'^(\d{4})-(0[1-9]|1[0-2])$')


class RentalFilter(OrganizationFilterSet):
    """?status=current|ending|upcoming|ended, con "hoy" en la zona del usuario."""
    status = django_filters.ChoiceFilter(choices=RentalStatus.choices, method='filter_status')

    class Meta:
        model = Rental
        fields = ['active', 'property', 'tenant', 'status']

    def filter_status(self, queryset, name, value):
        return queryset.with_status(value, timezone.localdate())


class PaymentFilter(OrganizationFilterSet):
    """
    Cuotas por mes de vencimiento (?month=2026-11), por rango (?due_date__gte=&due_date__lt=),
    por estado (?state=paid|unpaid|overdue|pending) y vigencia (?in_force=true excluye las cuotas
    sin efecto de contratos finalizados). Los estados sin pagar solo cuentan cuotas vigentes.
    """
    month = django_filters.CharFilter(method='filter_month')
    state = django_filters.ChoiceFilter(
        choices=[('paid', 'Pagada'), ('unpaid', 'Sin pagar'), ('overdue', 'Atrasada'), ('pending', 'Por vencer')],
        method='filter_state',
    )
    in_force = django_filters.BooleanFilter(method='filter_in_force')

    class Meta:
        model = Payment
        fields = {'rental': ['exact'], 'due_date': ['exact', 'gte', 'lt'], 'payment_date': ['exact']}

    def filter_month(self, queryset, name, value):
        match = MONTH_RE.match(value or '')
        if not match:
            raise ValidationError({'month': 'Usa el formato AAAA-MM, por ejemplo 2026-11.'})
        start = date(int(match[1]), int(match[2]), 1)
        return queryset.filter(due_date__gte=start, due_date__lt=start + relativedelta(months=1))

    def filter_state(self, queryset, name, value):
        if value == 'paid':
            return queryset.filter(payment_date__isnull=False)
        unpaid = queryset.in_force().filter(payment_date__isnull=True)
        today = timezone.localdate()
        if value == 'overdue':
            return unpaid.filter(due_date__lt=today)
        if value == 'pending':
            return unpaid.filter(due_date__gte=today)
        return unpaid

    def filter_in_force(self, queryset, name, value):
        return queryset.in_force() if value else queryset.filter(voided_q())
