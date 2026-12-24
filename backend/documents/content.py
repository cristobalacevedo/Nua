"""Qué dice cada documento al emitirse, y su huella. Todo en texto y enteros: lo mismo da siempre el mismo JSON."""
import hashlib
import json
from decimal import ROUND_HALF_UP, Decimal

from core.dates import month_name_es
from properties.late_fees import clause_text
from properties.refs import full_name
from reconciliation.codes import payment_code


def content_hash(content: dict) -> str:
    canonical = json.dumps(content, sort_keys=True, separators=(',', ':'), ensure_ascii=False)
    return hashlib.sha256(canonical.encode()).hexdigest()


def month_label(day) -> str:
    return f'{month_name_es(day.month)} de {day.year}'


def organization_block(organization) -> dict:
    unit = f', {organization.unit}' if organization.unit else ''
    return {'name': organization.legal_display, 'display_name': organization.display_name, 'rut': organization.rut,
            'address': f'{organization.street} {organization.street_number}{unit}, {organization.town.name}',
            'email': organization.email, 'phone': organization.phone}


def address(prop) -> str:
    unit = f', {prop.num2}' if prop.num2 else ''
    return f'{prop.street_name} {prop.num1}{unit}, {prop.town.name}'


def receipt_content(payment) -> dict:
    rental = payment.rental
    prop = rental.property
    schedule = list(type(payment).objects.filter(rental=rental).order_by('due_date', 'id').values_list('pk', flat=True))
    uf = {} if payment.amount_uf is None else {
        'amount_uf': str(payment.amount_uf), 'uf_value': str(payment.uf_value), 'uf_date': payment.uf_date.isoformat()}
    return {
        'organization': organization_block(payment.organization),
        'tenant': {'name': full_name(rental.tenant), 'rut': rental.tenant.rut},
        'landlord': {'name': full_name(prop.landlord), 'rut': prop.landlord.rut},
        'property': address(prop),
        'contract': {'code': payment_code(rental), 'start': rental.start_date.isoformat(),
                     'end': rental.end_date.isoformat(), 'late_fee_clause': clause_text(rental)},
        'installment': {'number': schedule.index(payment.pk) + 1, 'of': len(schedule),
                        'month': month_label(payment.due_date), 'due_date': payment.due_date.isoformat()},
        'payment': {'date': payment.payment_date.isoformat(), 'method': payment.payment_method or '',
                    'rent': payment.amount, 'late_fee': payment.late_fee, 'late_fee_waived': payment.late_fee_waived,
                    'days_late': max((payment.payment_date - payment.due_date).days, 0), **uf},
        'total': payment.amount + payment.late_fee,
    }


def commission(rent: int, percent) -> int:
    return int((Decimal(rent) * Decimal(percent or 0) / 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def settlement_content(organization, landlord, month, payments, expenses) -> dict:
    """La rendición del mes: arriendos y multas cobrados, menos la comisión y los gastos de sus propiedades."""
    collected = [{
        'property': address(p.rental.property), 'tenant': full_name(p.rental.tenant),
        'installment': month_label(p.due_date), 'date': p.payment_date.isoformat(), 'rent': p.amount,
        'late_fee': p.late_fee, 'commission_percent': str(p.rental.property.management_fee_percent or 0),
        'commission': commission(p.amount, p.rental.property.management_fee_percent),
    } for p in payments]
    spent = [{'property': address(e.property), 'date': e.date.isoformat(), 'category': e.category,
              'description': e.description, 'amount': e.amount} for e in expenses]
    totals = {'rent': sum(row['rent'] for row in collected), 'late_fees': sum(row['late_fee'] for row in collected),
              'commission': sum(row['commission'] for row in collected),
              'expenses': sum(row['amount'] for row in spent)}
    return {
        'organization': organization_block(organization),
        'landlord': {'name': full_name(landlord), 'rut': landlord.rut},
        # A qué cuenta se transfiere, sin el número completo.
        'account': {'bank': landlord.bank.name, 'type': landlord.bank_account_type.name,
                    'last_digits': landlord.account_num[-4:]},
        'month': month.strftime('%Y-%m'), 'month_label': month_label(month),
        'payments': collected, 'expenses': spent, 'totals': totals,
        'total': totals['rent'] + totals['late_fees'] - totals['commission'] - totals['expenses'],
    }
