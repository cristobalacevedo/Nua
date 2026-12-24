"""
Emitir y anular comprobantes de pago y liquidaciones (RF08).

- **Comprobante**: uno vigente por cuota pagada. Lo emite el registro del pago (a mano o por la conciliación);
  corregir el registro lo anula y emite otro, y anular el registro lo anula. El de un pago anterior a esta
  función se emite la primera vez que se pide.
- **Liquidación**: lo cobrado a los arrendatarios de un propietario en un mes (arriendo y multas), menos la
  comisión de administración y los gastos de sus propiedades. Lo que se registró tarde, con fecha de un mes ya
  liquidado, entra en la siguiente: nada queda fuera ni se rinde dos veces. Una cuota o un gasto liquidados no
  se cambian mientras la liquidación siga vigente.
"""
from datetime import date

from dateutil.relativedelta import relativedelta
from django.db import transaction
from django.db.models import Max
from django.utils import timezone

from organizations.models import Organization
from properties.models import Expense, Payment

from .content import content_hash, month_label, receipt_content, settlement_content
from .models import DocumentItem, DocumentKind, DocumentVoid, IssuedDocument


class DocumentError(Exception):
    def __init__(self, message):
        super().__init__(message)
        self.message = message


def in_force(kind, **lookup):
    """Los documentos vigentes (sin anular)."""
    return IssuedDocument.objects.filter(kind=kind, void__isnull=True, **lookup)


def _user_name(user):
    return (user.get_full_name() or user.email) if user else ''


def _issue(organization, kind, content, user, items=(), **fields):
    # La corredora bloqueada: dos emisiones a la vez toman números seguidos.
    Organization.objects.select_for_update(of=('self',)).get(pk=organization.pk)
    last = IssuedDocument.objects.filter(organization=organization, kind=kind).aggregate(n=Max('number'))['n'] or 0
    now = timezone.now()
    content = {**content, 'number': last + 1, 'issued_at': timezone.localtime(now).isoformat(timespec='minutes'),
               'issued_by': _user_name(user)}
    document = IssuedDocument.objects.create(
        organization=organization, kind=kind, number=last + 1, total=content['total'], content=content,
        content_hash=content_hash(content), issued_by=user, created_at=now, **fields)
    DocumentItem.objects.bulk_create([DocumentItem(organization=organization, document=document, **item)
                                      for item in items])
    return document


def void(document, user, reason):
    if document.void_or_none is not None:
        raise DocumentError(f'La {document} ya está anulada.' if document.kind == DocumentKind.SETTLEMENT
                            else f'El {document} ya está anulado.')
    return DocumentVoid.objects.create(organization_id=document.organization_id, document=document,
                                       reason=reason[:255], voided_by=user)


# ── Comprobantes ──

def receipt_of(payment):
    return in_force(DocumentKind.RECEIPT, payment=payment).select_related('void').first()


def issue_receipt(payment, user):
    """El comprobante vigente de una cuota pagada; lo emite si no lo tiene."""
    with transaction.atomic():
        Organization.objects.select_for_update(of=('self',)).get(pk=payment.organization_id)
        existing = receipt_of(payment)
        if existing is not None:
            return existing
        payment = (Payment.objects.select_related('organization__town', 'rental__tenant', 'rental__property__town',
                                                  'rental__property__landlord').get(pk=payment.pk))
        return _issue(payment.organization, DocumentKind.RECEIPT, receipt_content(payment), user, payment=payment)


def void_receipt(payment, user, reason):
    existing = receipt_of(payment)
    if existing is not None:
        void(existing, user, reason)


# ── Liquidaciones ──

def settlement_of(record):
    """La liquidación vigente en que está una cuota o un gasto; None si no está en ninguna."""
    field = 'payment' if isinstance(record, Payment) else 'expense'
    item = (DocumentItem.objects.filter(**{field: record}, document__void__isnull=True)
            .select_related('document').first())
    return item.document if item else None


def settled_message(what, settlement):
    return (f'{what} está en la liquidación {settlement.code} de {month_label(settlement.month)}: '
            'anúlala primero para poder cambiarlo.')


def _records(landlord, month):
    """(cuotas pagadas, gastos) del mes que faltan por liquidar, más los rezagados de meses ya liquidados."""
    first = (in_force(DocumentKind.SETTLEMENT, landlord=landlord).order_by('month')
             .values_list('month', flat=True).first())
    start, end = min(first or month, month), month + relativedelta(months=1)
    settled = DocumentItem.objects.filter(document__void__isnull=True)
    payments = (Payment.objects.filter(rental__property__landlord=landlord, payment_date__gte=start,
                                       payment_date__lt=end)
                .exclude(pk__in=settled.filter(payment__isnull=False).values('payment'))
                .select_related('rental__tenant', 'rental__property__town').order_by('payment_date', 'id'))
    expenses = (Expense.objects.filter(property__landlord=landlord, date__gte=start, date__lt=end)
                .exclude(pk__in=settled.filter(expense__isnull=False).values('expense'))
                .select_related('property__town').order_by('date', 'id'))
    return list(payments), list(expenses)


def check_month(landlord, month: date, today: date):
    if month > today.replace(day=1):
        raise DocumentError('Todavía no se puede liquidar un mes que no empieza.')
    current = in_force(DocumentKind.SETTLEMENT, landlord=landlord, month=month).first()
    if current is not None:
        raise DocumentError(f'{month_label(month).capitalize()} ya está liquidado ({current.code}). '
                            'Para rehacerlo, anula esa liquidación.')


def preview_settlement(landlord, month):
    """Lo que diría la liquidación si se emitiera ahora (no guarda nada)."""
    return settlement_content(landlord.organization, landlord, month, *_records(landlord, month))


def issue_settlement(landlord, month, user, today):
    with transaction.atomic():
        Organization.objects.select_for_update(of=('self',)).get(pk=landlord.organization_id)
        check_month(landlord, month, today)
        payments, expenses = _records(landlord, month)
        if not payments and not expenses:
            raise DocumentError(f'No hay pagos ni gastos por liquidar en {month_label(month)}.')
        content = settlement_content(landlord.organization, landlord, month, payments, expenses)
        return _issue(landlord.organization, DocumentKind.SETTLEMENT, content, user,
                      items=[*({'payment': p} for p in payments), *({'expense': e} for e in expenses)],
                      landlord=landlord, month=month)
