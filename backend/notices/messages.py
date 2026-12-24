"""Los correos, en texto simple: qué se debe, cuándo, cómo se paga y a quién responder."""
from django.conf import settings

from core.dates import month_name_es
from properties.late_fees import accrued, clause_text
from properties.refs import full_name, property_ref
from reconciliation.codes import payment_code


def clp(amount):
    return '$' + f'{amount:,}'.replace(',', '.')


def day(value):
    return f'{value.day} de {month_name_es(value.month)}'


def place(prop):
    ref = property_ref(prop)
    return ref['address'] + (f", {ref['unit']}" if ref['unit'] else '')


def when(days):
    return {0: 'hoy', 1: 'mañana'}.get(days, f'en {days} días')


def signature(organization):
    contact = ' · '.join(filter(None, [organization.email, organization.phone]))
    return '\n'.join(filter(None, ['--', organization.display_name, contact,
                                   'Este correo se envía con Nua por encargo de la corredora.']))


def tenant_reminder(payment, today):
    """(asunto, texto) para el arrendatario cuya cuota vence en 3 días o menos."""
    rental, organization = payment.rental, payment.organization
    days = (payment.due_date - today).days
    amount = clp(payment.amount)
    lines = [f'Hola, {rental.tenant.name}:', '',
             f'El arriendo de {place(rental.property)} vence {when(days)}, el {day(payment.due_date)}.', '']
    if payment.amount_uf is not None:
        uf = f'{payment.amount_uf}'.replace('.', ',')
        lines.append(f'Monto: {uf} UF, {amount}' + (' con la UF de hoy. Si pagas el día del vencimiento, se usa la UF '
                                                    'de ese día.' if payment.estimated and days else '.'))
    else:
        lines.append(f'Monto: {amount}.')
    if organization.bank_id and organization.bank_account_number:
        account = f'{organization.bank_account_type.name} ' if organization.bank_account_type_id else 'cuenta '
        lines.append(f'Transfiere a {organization.legal_display}, RUT {organization.rut}, {organization.bank.name}, '
                     f'{account}{organization.bank_account_number}.')
    lines.append(f'Escribe {payment_code(rental)} en el comentario de la transferencia: así se reconoce tu pago.')
    if rental.late_fee_type:
        lines.append(f'Si se paga con atraso, el contrato contempla una multa de {clause_text(rental)}.')
    lines += ['', 'Si ya pagaste, no tienes que hacer nada.', '', signature(organization)]
    return f'Tu arriendo vence {when(days)}: {amount}', '\n'.join(lines)


def overdue_digest(payments, recipient, today):
    """(asunto, texto) para el corredor a cargo: las cuotas que quedaron atrasadas desde el último aviso."""
    count = len(payments)
    subject = 'Una cuota quedó atrasada' if count == 1 else f'{count} cuotas quedaron atrasadas'
    lines = [f'Hola, {recipient.first_name or "equipo"}:', '',
             'Esta cuota venció y no tiene un pago registrado:' if count == 1
             else 'Estas cuotas vencieron y no tienen un pago registrado:', '']
    for payment in payments:
        fee = accrued(payment, today)
        lines.append(f'- {place(payment.rental.property)} · {full_name(payment.rental.tenant)} · venció el '
                     f'{day(payment.due_date)} · {clp(payment.amount)}' + (f' más {clp(fee)} de multa' if fee else ''))
    months = sorted({f'{p.due_date:%Y-%m}' for p in payments})
    lines += ['', f'Revísalas en Nua: {settings.FRONTEND_URL.rstrip("/")}/dashboard/pagos?mes={months[-1]}', '',
              signature(payments[0].organization)]
    return subject, '\n'.join(lines)
