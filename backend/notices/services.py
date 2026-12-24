"""
Recordatorios y avisos de pago (RF12). Los envía la tarea diaria (`manage.py daily` o `send_notices`):

- **Al arrendatario**, un correo cuando su cuota vence en 3 días o menos (`Organization.remind_tenants`, apagado
  hasta que la corredora lo active: escribe a sus clientes en su nombre).
- **Al corredor a cargo** (o al titular, si la propiedad no tiene uno), un correo con las cuotas que quedaron
  atrasadas (`Organization.notify_overdue`) y los avisos dentro de Nua: por vencer, atrasadas y contratos por
  terminar.

Cada cuota se avisa una vez por tipo (`Notice`). El registro y el correo van juntos: si el correo falla, no
queda registrado y se intenta de nuevo al día siguiente. Solo para corredoras con acceso completo.
"""
import logging
from collections import defaultdict
from datetime import timedelta
from email.utils import formataddr, parseaddr

from django.conf import settings
from django.core.mail import EmailMessage
from django.db import transaction
from django.db.models import Exists, OuterRef

from core.models import Notification
from properties.models import ENDING_WINDOW_DAYS, Payment, Rental

from .messages import clp, day, overdue_digest, place, tenant_reminder
from .models import Notice, NoticeKind

logger = logging.getLogger(__name__)

REMINDER_DAYS = 3


def email_configured() -> bool:
    """En producción hace falta la cuenta de correo (EMAIL_HOST); en desarrollo los correos salen en la consola."""
    return bool(settings.EMAIL_HOST) or settings.DEBUG


def _send(organization, to, subject, body):
    # Sale de la cuenta de Nua con el nombre de la corredora, y se responde a la corredora.
    address = parseaddr(settings.DEFAULT_FROM_EMAIL)[1]
    EmailMessage(subject, body, from_email=formataddr((f'{organization.display_name} (Nua)', address)), to=[to],
                 reply_to=[organization.email] if organization.email else None).send()


def _pending(organization, kind, **due):
    already = Notice.objects.filter(payment=OuterRef('pk'), kind=kind)
    return (Payment.objects.in_force()
            .filter(~Exists(already), organization=organization, payment_date__isnull=True, **due)
            .select_related('organization__bank', 'organization__bank_account_type', 'rental__tenant',
                            'rental__property__town', 'rental__property__agent').order_by('due_date', 'id'))


def _responsible(prop, titular):
    agent = prop.agent
    return agent if agent is not None and agent.is_active else titular


def _notify(user, title, message, kind, link):
    if user is not None:
        Notification.objects.create(user=user, title=title, message=message, type=kind, link=link)


def _due_soon(organization, titular, today, by_email, result):
    for payment in _pending(organization, NoticeKind.DUE_SOON, due_date__gte=today,
                            due_date__lte=today + timedelta(days=REMINDER_DAYS)):
        rental = payment.rental
        to = rental.tenant.email if by_email and organization.remind_tenants else ''
        try:
            with transaction.atomic():
                Notice.objects.create(organization=organization, kind=NoticeKind.DUE_SOON, payment=payment, recipient=to)
                _notify(_responsible(rental.property, titular), 'Cuota por vencer',
                        f'{rental.tenant.name}, {place(rental.property)}: {clp(payment.amount)} vence el '
                        f'{day(payment.due_date)}.' + (' Le enviamos el recordatorio.' if to else ''),
                        'payment_due', f'/dashboard/arriendos?arriendo={rental.public_id}')
                if to:
                    _send(organization, to, *tenant_reminder(payment, today))
                    result['reminders'] += 1
        except Exception:  # un correo que falla no detiene los demás
            logger.exception('No se pudo enviar el recordatorio de la cuota %s', payment.public_id)
            result['failed'] += 1


def _overdue(organization, titular, today, by_email, result):
    groups = defaultdict(list)
    for payment in _pending(organization, NoticeKind.OVERDUE, due_date__lt=today):
        groups[_responsible(payment.rental.property, titular)].append(payment)
    for user, payments in groups.items():
        to = user.email if user is not None and by_email and organization.notify_overdue else ''
        try:
            with transaction.atomic():
                for payment in payments:
                    Notice.objects.create(organization=organization, kind=NoticeKind.OVERDUE, payment=payment,
                                          recipient=to)
                count = len(payments)
                _notify(user, 'Una cuota quedó atrasada' if count == 1 else f'{count} cuotas quedaron atrasadas',
                        ', '.join(place(p.rental.property) for p in payments[:3])
                        + (f' y {count - 3} más' if count > 3 else ''), 'payment_overdue',
                        f'/dashboard/pagos?mes={payments[-1].due_date:%Y-%m}')
                if to:
                    _send(organization, to, *overdue_digest(payments, user, today))
                    result['overdue'] += 1
        except Exception:
            logger.exception('No se pudo avisar las cuotas atrasadas a la cuenta %s', user and user.public_id)
            result['failed'] += 1


def _ending(organization, titular, today):
    rentals = (Rental.objects.filter(organization=organization, active=True, expiration_notified=False,
                                     end_date__gte=today, end_date__lte=today + timedelta(days=ENDING_WINDOW_DAYS))
               .select_related('tenant', 'property__town', 'property__agent'))
    for rental in rentals:
        _notify(_responsible(rental.property, titular), 'Contrato por terminar',
                f'El contrato de {rental.tenant.name}, {place(rental.property)}, termina el {day(rental.end_date)}.',
                'rental_expiring', f'/dashboard/arriendos?arriendo={rental.public_id}')
        rental.expiration_notified = True
        rental.save(update_fields=['expiration_notified', 'updated_at'])


def send_notices(organization, today) -> dict:
    """Los avisos del día de una corredora: {'reminders', 'overdue', 'failed'}. Va dentro de organization_context."""
    result = {'reminders': 0, 'overdue': 0, 'failed': 0}
    titular = organization.users.filter(role='MASTER', is_active=True).first()
    by_email = email_configured()
    _due_soon(organization, titular, today, by_email, result)
    _overdue(organization, titular, today, by_email, result)
    _ending(organization, titular, today)
    return result
