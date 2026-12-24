"""
Canon en UF (RF05): el contrato se pacta en UF y cada cuota se cobra en pesos.

Regla (decisión del 2026-12-24): la cuota vale su monto en UF por la UF del **día de vencimiento**; pagarla
con atraso no cambia la deuda. Si se paga antes de vencer, vale la UF del día del pago. En una fórmula, la UF
que corresponde es la del día min(vencimiento, pago) (`pricing_day`).

`Payment.amount` guarda siempre los pesos, así todas las sumas (Resumen, propietarios, conciliación) sirven
igual para los dos tipos de contrato. Junto al monto quedan la UF usada (`uf_value`) y su día (`uf_date`):

- `uf_date` igual al vencimiento, o la cuota pagada: el monto es definitivo.
- Si no (`Payment.estimated`): es una estimación con la última UF conocida. Se actualiza una vez al día
  (`refresh_uf_amounts`, en la primera petición del día de cada corredora o con `manage.py sync_uf`) y
  queda fija al vencer. Fijarla deja una versión en el historial; las estimaciones diarias, no.

`Rental.price_clp` de un contrato en UF es su canon a la última UF conocida: se actualiza junto con las cuotas.
"""
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from django.core.cache import cache
from django.db import transaction
from django.db.models import DecimalField, F, IntegerField, Value
from django.db.models.functions import Cast, Round
from django.utils import timezone

from core.uf_utils import UF_CACHE_SECONDS, UF_RETRY_SECONDS, get_uf_quote, get_uf_values

from .installments import build_installments
from .models import Payment, Rental

UF_FIELDS = ('amount', 'uf_value', 'uf_date')


class UFUnavailable(Exception):
    """No hay una UF para calcular el monto: ninguna fuente responde y no está guardada."""

    def __init__(self, day):
        self.day = day
        self.message = (f"No pudimos obtener la UF del {day.strftime('%d/%m/%Y')} para calcular el monto. "
                        "Intenta de nuevo en unos minutos.")
        super().__init__(self.message)


def to_clp(amount_uf, uf_value) -> int:
    """Pesos de un monto en UF, al entero más cercano (testdata/uf.json, igual que ufToClp del frontend)."""
    return int((Decimal(amount_uf) * Decimal(uf_value)).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def pricing_day(due_date, payment_date, today):
    """Día cuya UF fija el monto: el vencimiento o, si se paga (o se calcula) antes, ese día."""
    return min(due_date, payment_date or today)


def last_known_uf(today):
    """(UF, su día) de hoy o la última guardada; UFUnavailable si nunca se obtuvo una."""
    quote = get_uf_quote(today)
    if quote['value'] is None:
        raise UFUnavailable(today)
    return Decimal(str(quote['value'])), date.fromisoformat(quote['date'])


def _price(payment, value, day):
    payment.amount = to_clp(payment.amount_uf, value)
    payment.uf_value = value
    payment.uf_date = day


def price_unpaid(payments, today):
    """Fija el monto de las cuotas vencidas y estima el de las demás (no guarda)."""
    days = [(p, pricing_day(p.due_date, None, today)) for p in payments]
    exact = get_uf_values(day for _, day in days)
    fallback = None
    for payment, day in days:
        if day in exact:
            _price(payment, exact[day], day)
        else:
            fallback = fallback or last_known_uf(today)
            _price(payment, *fallback)


def settle(payment):
    """Monto definitivo de una cuota pagada, según su fecha de pago (no guarda). UFUnavailable sin esa UF."""
    day = pricing_day(payment.due_date, payment.payment_date, None)
    if payment.uf_date == day:
        return
    exact = get_uf_values([day])
    if day not in exact:
        raise UFUnavailable(day)
    _price(payment, exact[day], day)


def reprice(payment, today):
    """Recalcula una cuota en UF tras registrar, cambiar o anular su pago (no guarda). En pesos no hace nada."""
    if payment.amount_uf is None:
        return
    if payment.payment_date is not None:
        settle(payment)
    elif payment.uf_date != payment.due_date:
        price_unpaid([payment], today)


def new_installments(rental, today) -> list:
    """Las cuotas de un contrato nuevo, sin guardar. bulk_create no pasa por save(): la corredora va aquí."""
    price, first = (rental.price_uf, rental.prorated_uf) if rental.is_uf else (rental.price_clp, rental.prorated_amount)
    schedule = build_installments(rental.start_date, rental.duration_months, price, rental.is_prorated, first)
    field = 'amount_uf' if rental.is_uf else 'amount'
    payments = [Payment(organization_id=rental.organization_id, rental=rental, due_date=due_date, **{field: amount})
                for due_date, amount in schedule]
    if rental.is_uf:
        price_unpaid(payments, today)
    return payments


def _clp_sql(field, value):
    return Cast(Round(F(field) * Value(value, output_field=DecimalField(max_digits=10, decimal_places=2)),
                      output_field=DecimalField(max_digits=20, decimal_places=0)), IntegerField())


def refresh_uf_amounts(organization_id, today=None, force=False):
    """
    Pone al día los montos en pesos de los contratos en UF de una corredora: fija las cuotas que vencieron y
    vuelve a estimar las que faltan. Corre una vez al día por corredora (la llama OrganizationScopedMixin en
    cada petición) y se repite a los 10 minutos si faltó una UF. Nunca lanza UFUnavailable: sin UF, los
    montos quedan como estaban.
    """
    today = today or timezone.localdate()
    key = f'uf_amounts:{organization_id}:{today.isoformat()}'
    if organization_id is None or (not force and cache.get(key)):
        return
    complete = True
    rentals = Rental.objects.filter(organization_id=organization_id, is_uf=True)
    if rentals.exists():
        complete = _refresh(rentals, Payment.objects.in_force().filter(
            organization_id=organization_id, amount_uf__isnull=False, payment_date__isnull=True), today)
    # Al confirmar: si la petición falla y se revierte, los montos también, y hay que volver a hacerlo.
    transaction.on_commit(lambda: cache.set(key, True, UF_CACHE_SECONDS if complete else UF_RETRY_SECONDS))


def _refresh(rentals, unpaid, today):
    due = list(unpaid.filter(due_date__lte=today).exclude(uf_date=F('due_date'))
               .select_for_update(of=('self',)))
    exact = get_uf_values({p.due_date for p in due}) if due else {}
    for payment in due:
        if payment.due_date in exact:
            _price(payment, exact[payment.due_date], payment.due_date)
            payment.save(update_fields=[*UF_FIELDS, 'updated_at'])

    try:
        value, day = last_known_uf(today)
    except UFUnavailable:
        return False
    # Las que faltan por vencer y las vencidas cuya UF no se pudo obtener.
    unpaid.exclude(uf_date=F('due_date')).exclude(uf_date=day).update(
        amount=_clp_sql('amount_uf', value), uf_value=value, uf_date=day)
    rentals.filter(active=True).update(price_clp=_clp_sql('price_uf', value))
    return day == today and all(p.due_date in exact for p in due)
