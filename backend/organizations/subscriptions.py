"""
Ciclo de la suscripción de una corredora (anexos/plan-consola-plataforma.md, sección 4.6).

Las transiciones viven aquí y no en las vistas: la consola (fase 5), los comandos y los tests usan la
misma regla. Una transición que no corresponde lanza InvalidTransition (la consola responderá 409).

| Estado     | Acceso                        | Puede pasar a                    |
| trial      | completo (vencida: solo lectura) | active, suspended, cancelled  |
| active     | completo                      | past_due, suspended, cancelled   |
| past_due   | completo, con aviso           | active, suspended, cancelled     |
| suspended  | solo lectura                  | active, cancelled                |
| cancelled  | sin acceso                    | —                                |
"""
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from .models import TRIAL_EXPIRED, Subscription, SubscriptionStatus as S

ALLOWED = {
    S.TRIAL: {S.ACTIVE, S.SUSPENDED, S.CANCELLED},
    S.ACTIVE: {S.PAST_DUE, S.SUSPENDED, S.CANCELLED},
    S.PAST_DUE: {S.ACTIVE, S.SUSPENDED, S.CANCELLED},
    S.SUSPENDED: {S.ACTIVE, S.CANCELLED},
    S.CANCELLED: set(),
}

DEFAULT_TRIAL_DAYS = 30


class InvalidTransition(Exception):
    """La suscripción no puede pasar a ese estado desde el actual."""


# ── Acceso de la corredora según el estado ──

class Access:
    FULL = 'full'
    READ_ONLY = 'read_only'
    NONE = 'none'


READ_ONLY_MESSAGES = {
    S.SUSPENDED: "La cuenta de la corredora está suspendida: solo lectura.",
    TRIAL_EXPIRED: "La prueba terminó: la cuenta está en solo lectura hasta que se active.",
}
CANCELLED_MESSAGE = "La suscripción de tu corredora está cancelada: ya no puedes ingresar. Escribe a Nua si necesitas tus datos."


def effective_status(organization, today=None):
    """Estado de la suscripción con la prueba vencida aparte; None sin suscripción."""
    subscription = organization.subscription_or_none if organization else None
    if subscription is None:
        return None
    return subscription.effective_status(today or timezone.localdate())


def access_for_status(status):
    """FULL, READ_ONLY (suspendida o prueba vencida) o NONE (cancelada); sin suscripción (None), FULL."""
    if status == S.CANCELLED:
        return Access.NONE
    if status in READ_ONLY_MESSAGES:
        return Access.READ_ONLY
    return Access.FULL


def organization_access(organization, today=None):
    """
    FULL, READ_ONLY (suspendida o prueba vencida) o NONE (cancelada). Una corredora sin suscripción
    (creada fuera de la consola, p. ej. en un test) tiene acceso completo.
    """
    return access_for_status(effective_status(organization, today))


def read_only_message(organization, today=None):
    return READ_ONLY_MESSAGES.get(effective_status(organization, today), READ_ONLY_MESSAGES[S.SUSPENDED])


# ── Transiciones ──

def start_subscription(organization, plan, *, status=S.TRIAL, trial_days=DEFAULT_TRIAL_DAYS, next_billing_date=None):
    """Alta de la suscripción (la usará el alta de la consola; hoy, las semillas y las migraciones)."""
    if plan.organization_kind != organization.kind:
        raise ValueError("El plan es para otro tipo de corredora.")
    today = timezone.localdate()
    return Subscription.objects.create(
        organization=organization, plan=plan, status=status,
        trial_ends_at=today + timedelta(days=trial_days) if status == S.TRIAL else None,
        next_billing_date=next_billing_date, status_changed_at=timezone.now(),
    )


def _locked(organization):
    return Subscription.objects.select_for_update().get(organization=organization)


def _move(organization, target, reason, **fields):
    with transaction.atomic():
        subscription = _locked(organization)
        if target not in ALLOWED[subscription.status]:
            raise InvalidTransition(
                f"Una suscripción {subscription.get_status_display().lower()} no puede pasar a "
                f"{S(target).label.lower()}."
            )
        subscription.status = target
        subscription.status_changed_at = timezone.now()
        subscription.status_reason = reason or ''
        for name, value in fields.items():
            setattr(subscription, name, value)
        subscription.save()
    organization.subscription = subscription
    return subscription


def _require_reason(reason):
    if not (reason or '').strip():
        raise ValueError("Indica el motivo.")


def mark_paid(organization, reason='', next_billing_date=None):
    """En prueba o con pago pendiente → al día."""
    return _move(organization, S.ACTIVE, reason, next_billing_date=next_billing_date, trial_ends_at=None)


def mark_past_due(organization, reason=''):
    return _move(organization, S.PAST_DUE, reason)


def suspend(organization, reason):
    _require_reason(reason)
    return _move(organization, S.SUSPENDED, reason, suspended_at=timezone.now())


def reactivate(organization, reason=''):
    """Suspendida → al día."""
    return _move(organization, S.ACTIVE, reason, suspended_at=None, trial_ends_at=None)


def cancel(organization, reason):
    _require_reason(reason)
    return _move(organization, S.CANCELLED, reason, cancelled_at=timezone.now())


def extend_trial(organization, until, reason=''):
    """Extiende una prueba (también una vencida) hasta `until`, que no puede ser pasado."""
    if until < timezone.localdate():
        raise ValueError("La nueva fecha de término de la prueba no puede ser pasada.")
    with transaction.atomic():
        subscription = _locked(organization)
        if subscription.status != S.TRIAL:
            raise InvalidTransition("Solo se extiende una suscripción en prueba.")
        subscription.trial_ends_at = until
        subscription.status_reason = reason or ''
        subscription.save()
    organization.subscription = subscription
    return subscription


def change_plan(organization, plan, reason=''):
    """Cambia el plan (no borra nada si el nuevo límite queda bajo el uso: solo impide crear más)."""
    if plan.organization_kind != organization.kind:
        raise ValueError("El plan es para otro tipo de corredora.")
    with transaction.atomic():
        subscription = _locked(organization)
        if subscription.status == S.CANCELLED:
            raise InvalidTransition("Una suscripción cancelada no cambia de plan.")
        subscription.plan = plan
        subscription.status_reason = reason or ''
        subscription.save()
    organization.subscription = subscription
    return subscription
