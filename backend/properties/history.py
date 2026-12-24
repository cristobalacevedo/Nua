"""
La historia de un contrato en orden cronológico (RF11): quién lo creó, finalizó o reactivó y qué pasó con sus
cuotas. Sale de las versiones de simple_history, que la app no puede modificar (organizations/history_guard.py);
aquí solo se comparan una con la anterior y se cuentan en palabras.
"""
from core.dates import month_name_es
from core.migration_utils import INITIAL_LOAD

from .models import Payment, Rental


def _clp(amount):
    return '$' + f'{amount:,}'.replace(',', '.')


def _day(value):
    return f'{value.day} de {month_name_es(value.month)} de {value.year}'


def _event(version, kind, title, detail=''):
    user = version.history_user
    return {'id': f'{kind}-{version.history_id}', 'date': version.history_date, 'type': kind, 'title': title,
            'detail': detail, 'user': (user.get_full_name() or user.email) if user else ''}


def _pairs(versions, key):
    """(versión, la anterior del mismo registro)."""
    last = {}
    for version in versions:
        yield version, last.get(key(version))
        last[key(version)] = version


def _rental_event(version, before):
    if before is None:
        terms = f'{version.duration_months} meses desde el {_day(version.start_date)}'
        price = f'{version.price_uf} UF'.replace('.', ',') if version.is_uf else _clp(version.price_clp)
        return _event(version, 'created', 'Se creó el contrato', f'{price} al mes, {terms}')
    if version.active != before.active:
        return (_event(version, 'reactivated', 'Se reactivó el contrato') if version.active
                else _event(version, 'ended', 'Se finalizó el contrato', f'Con fecha {_day(version.ended_on)}'))
    if version.payment_method != before.payment_method:
        return _event(version, 'updated', 'Cambió el medio de pago del contrato',
                      f'De {before.payment_method} a {version.payment_method}')
    return None


def _payment_event(version, before):
    if before is None:
        return None
    installment = f'la cuota del {_day(version.due_date)}'
    if version.payment_date != before.payment_date:
        if version.payment_date is None:
            return _event(version, 'annulled', f'Se anuló el registro del pago de {installment}',
                          f'Estaba pagada el {_day(before.payment_date)}, {_clp(before.amount + before.late_fee)}')
        parts = [f'{_clp(version.amount + version.late_fee)} el {_day(version.payment_date)}', version.payment_method or '']
        if version.late_fee:
            parts.append(f'incluye {_clp(version.late_fee)} de multa')
        if version.late_fee_waived:
            parts.append(f'multa de {_clp(version.late_fee_waived)} no cobrada')
        title = 'Se corrigió la fecha del pago de' if before.payment_date else 'Se registró el pago de'
        return _event(version, 'paid', f'{title} {installment}', ', '.join(filter(None, parts)))
    if version.payment_date and (version.payment_method, version.late_fee) != (before.payment_method, before.late_fee):
        return _event(version, 'paid', f'Se corrigió el pago de {installment}',
                      f'{_clp(version.amount + version.late_fee)}, {version.payment_method}')
    if version.amount_uf is not None and version.uf_date == version.due_date != before.uf_date:
        return _event(version, 'priced', f'Se fijó el monto de {installment}',
                      f'{_clp(version.amount)}, con la UF de ese día')
    return None


def _notice_events(rental):
    """Los correos enviados por sus cuotas (RF12, notices/models.py)."""
    from notices.models import Notice, NoticeKind

    for notice in Notice.objects.filter(payment__rental=rental).select_related('payment'):
        if notice.recipient:
            due = notice.kind == NoticeKind.DUE_SOON
            what = 'Se envió el recordatorio de' if due else 'Se avisó el atraso de'
            yield {'id': f'notice-{notice.pk}', 'date': notice.created_at, 'type': 'notice',
                   'title': f'{what} la cuota del {_day(notice.payment.due_date)}',
                   'detail': f'Por correo a {notice.recipient}', 'user': ''}


def rental_history(rental) -> list:
    """Los hechos del contrato, del más reciente al más antiguo."""
    rentals = Rental.history.filter(id=rental.pk).select_related('history_user').order_by('history_date', 'history_id')
    payments = list(Payment.history.filter(rental_id=rental.pk).select_related('history_user')
                    .order_by('history_date', 'history_id'))
    events = [_rental_event(version, before) for version, before in _pairs(rentals, lambda v: v.id)]
    events += [_payment_event(version, before) for version, before in _pairs(payments, lambda v: v.id)]
    # Las cuotas se crean todas juntas: un solo hecho. Las anteriores al historial no tienen a quién nombrar.
    created = [v for v in payments if v.history_type == '+' and v.history_change_reason != INITIAL_LOAD]
    if created:
        count = len(created)
        events.append(_event(created[0], 'installments', 'Se generó la cuota' if count == 1
                             else f'Se generaron las {count} cuotas'))
    events += _notice_events(rental)
    order = {'created': 0, 'installments': 1}  # al mismo tiempo: primero el contrato
    return sorted(filter(None, events), key=lambda e: (e['date'], order.get(e['type'], 2)), reverse=True)
