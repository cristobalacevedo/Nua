"""
Operaciones de la consola (plan, secciones 3.1 y 4.11). Cada una corre en una transacción junto con su
entrada de auditoría: no hay acción sin registro ni registro de una acción que falló. Las vistas solo
validan la entrada y llaman aquí.
"""
from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError

from accounts.activation import activation_link, expires_at
from accounts.models import RoleChoices
from core.utils import format_rut
from organizations import subscriptions
from organizations.models import Organization, OrganizationKind
from organizations.plans import check_user_quota
from organizations.subscriptions import InvalidTransition
from organizations.usage import compute_usage
from . import audit

User = get_user_model()


class Conflict(APIException):
    """Una transición de la suscripción que no corresponde al estado actual (409)."""

    status_code = status.HTTP_409_CONFLICT
    default_code = 'invalid_transition'

    def __init__(self, message):
        super().__init__({'detail': message, 'code': self.default_code})


def _justify(action, reason='', verification=''):
    try:
        audit.require_justification(action, reason, verification)
    except audit.MissingJustification as exc:
        raise ValidationError({'verification' if 'identidad' in str(exc) else 'reason': str(exc)})


def _link(user):
    link = activation_link(user)
    return {'activation_link': link, 'expires_at': expires_at(link.rsplit('.', 1)[-1]), 'sent_to': user.email}


def _username(email):
    base, n = email.strip().lower()[:150], 1
    candidate = base
    while User.objects.filter(username=candidate).exists():
        n += 1
        candidate = f"{base[:145]}-{n}"
    return candidate


# ── Corredoras ──

def create_organization(data, *, actor, request):
    """Corredora, suscripción y titular en una transacción; el enlace de activación se muestra una vez."""
    data = dict(data)
    plan, trial_days, titular_data = data.pop('plan'), data.pop('trial_days'), data.pop('titular')
    kind = data['kind']
    with transaction.atomic():
        organization = Organization.objects.create(**{k: v for k, v in data.items() if v is not None})
        status_ = subscriptions.S.TRIAL if trial_days else subscriptions.S.ACTIVE
        subscriptions.start_subscription(organization, plan, status=status_, trial_days=trial_days or 0)
        natural = kind == OrganizationKind.NATURAL
        titular = User(
            username=_username(titular_data['email']), email=titular_data['email'], role=RoleChoices.MASTER,
            organization=organization,
            # En persona natural, el titular es la persona: sus nombres y su RUT son los de la corredora.
            first_name=(organization.first_names if natural else titular_data.get('first_name', ''))[:150],
            last_name=(organization.last_names if natural else titular_data.get('last_name', ''))[:150],
            rut=organization.rut if natural else format_rut(titular_data['rut']),
        )
        titular.set_unusable_password()  # crea su clave con el enlace de activación
        titular.save()
        audit.record(audit.ORGANIZATION_CREATE, actor=actor, request=request, organization=organization,
                     target=organization, changes={'kind': kind, 'rut': organization.rut, 'plan': plan.code,
                                                   'trial_days': trial_days, 'titular': titular.email})
    return organization, _link(titular)


def update_organization(organization, data, *, actor, request):
    changes = {}
    for field, value in data.items():
        before = getattr(organization, field)
        before = before.pk if hasattr(before, 'pk') else before
        after = value.pk if hasattr(value, 'pk') else value
        if field in ('rut', 'legal_representative_rut') and after:
            after = format_rut(after)
        if before != after:
            changes[field] = {'before': before, 'after': after}
            setattr(organization, field, value)
    if not changes:
        return organization
    with transaction.atomic():
        organization.save()
        if organization.is_natural and 'rut' in changes:
            # En persona natural, el RUT del único usuario es el de la corredora.
            organization.users.filter(role=RoleChoices.MASTER).update(rut=organization.rut)
        audit.record(audit.ORGANIZATION_UPDATE, actor=actor, request=request, organization=organization,
                     target=organization, changes=changes)
    return organization


def set_limits(organization, data, *, actor, request):
    """Ajustes de Nua por sobre el plan. Bajar por debajo del uso no borra nada: solo impide crear más."""
    reason = data.pop('reason')
    _justify(audit.ORGANIZATION_LIMITS, reason)
    changes = {}
    for field in ('max_properties', 'max_users', 'max_storage_mb'):
        if field in data and getattr(organization, field) != data[field]:
            changes[field] = {'before': getattr(organization, field), 'after': data[field]}
            setattr(organization, field, data[field])
    with transaction.atomic():
        organization.save()
        audit.record(audit.ORGANIZATION_LIMITS, actor=actor, request=request, organization=organization,
                     target=organization, changes=changes, reason=reason)
    return limit_warnings(organization)


def limit_warnings(organization):
    """Avisos si el límite efectivo queda bajo el uso (según el último cálculo de OrganizationUsage)."""
    try:
        usage = organization.usage
    except Organization.usage.RelatedObjectDoesNotExist:
        return []
    warnings = []
    checks = (
        (organization.property_limit, usage.active_properties, "propiedades", "archivar"),
        (organization.user_limit, usage.users, "usuarios", "desactivar cuentas"),
    )
    for limit, used, noun, how in checks:
        if limit is not None and used > limit:
            warnings.append(f"La corredora ya usa {used} {noun} y el límite queda en {limit}: no se borra nada, "
                            f"pero no podrá crear más hasta {how} o ampliar el cupo.")
    storage_mb = organization.storage_limit_mb
    if storage_mb is not None and usage.storage_bytes > storage_mb * 1024 * 1024:
        warnings.append(f"La corredora ya usa más almacenamiento que los {storage_mb} MB del límite: no podrá subir "
                        "archivos hasta liberar espacio o ampliar el cupo.")
    return warnings


def convert_to_legal(organization, data, *, actor, request):
    """De persona natural a jurídica (nunca al revés): conserva la cartera, el equipo y el titular."""
    if not organization.is_natural:
        raise ValidationError({'detail': "La corredora ya es persona jurídica."})
    reason = data['reason']
    _justify(audit.ORGANIZATION_CONVERT, reason)
    before = {'kind': organization.kind, 'rut': organization.rut, 'display_name': organization.display_name}
    with transaction.atomic():
        organization.kind = OrganizationKind.LEGAL
        organization.rut = data['rut']
        organization.legal_name = data['legal_name']
        organization.display_name = data.get('display_name') or organization.display_name
        organization.business_activity = data['business_activity']
        organization.legal_representative_name = data['legal_representative_name']
        organization.legal_representative_rut = data['legal_representative_rut']
        organization.save()
        subscriptions.change_plan(organization, data['plan'], reason)
        audit.record(audit.ORGANIZATION_CONVERT, actor=actor, request=request, organization=organization,
                     target=organization, reason=reason,
                     changes={'before': before, 'after': {'kind': organization.kind, 'rut': organization.rut,
                                                          'display_name': organization.display_name,
                                                          'plan': data['plan'].code}})
    return organization


def transfer_ownership(organization, new_titular_id, *, reason, verification, actor, request):
    """Cuando el titular no puede hacerlo él mismo; exige verificación de identidad (plan, 4.8)."""
    _justify(audit.ORGANIZATION_TRANSFER_OWNERSHIP, reason, verification)
    new_titular = organization.users.filter(pk=new_titular_id, is_active=True).exclude(role=RoleChoices.MASTER).first()
    if new_titular is None:
        raise ValidationError({'new_titular': "Elige a alguien activo del equipo de la corredora (que no sea el titular)."})
    with transaction.atomic():
        Organization.objects.select_for_update().get(pk=organization.pk)
        old = organization.users.filter(role=RoleChoices.MASTER).first()
        if old is not None:
            old.role = RoleChoices.ADMIN
            old.save(update_fields=['role'])
        new_titular.role = RoleChoices.MASTER
        new_titular.save(update_fields=['role'])
        audit.record(audit.ORGANIZATION_TRANSFER_OWNERSHIP, actor=actor, request=request, organization=organization,
                     target=new_titular, reason=reason, verification=verification,
                     changes={'before': old.email if old else None, 'after': new_titular.email})
    return new_titular


# ── Suscripción ──

def subscription_action(organization, action, data, *, actor, request):
    reason = data['reason']
    if organization.subscription_or_none is None:
        raise ValidationError({'detail': "La corredora no tiene suscripción."})
    audit_action = f"subscription.{action.replace('-', '_')}"
    changes = {'before': organization.subscription.status}
    if action == 'cancel':
        confirmation = (data.get('confirmation') or '').strip().casefold()
        if confirmation != organization.display_name.strip().casefold():
            raise ValidationError({'confirmation': "Escribe el nombre de la corredora para confirmar."})
    if action == 'change-plan':
        plan = data.get('plan')
        if plan is None:
            raise ValidationError({'plan': "Elige el plan."})
        if plan.price_uf < organization.subscription.plan.price_uf:
            audit_action = audit.SUBSCRIPTION_CHANGE_PLAN_DOWN
        changes = {'before': organization.subscription.plan.code, 'after': plan.code}
    _justify(audit_action, reason)
    try:
        with transaction.atomic():
            if action == 'change-plan':
                subscriptions.change_plan(organization, data['plan'], reason)
            elif action == 'extend-trial':
                if not data.get('until'):
                    raise ValidationError({'until': "Indica hasta cuándo se extiende la prueba."})
                subscriptions.extend_trial(organization, data['until'], reason)
                changes['until'] = data['until'].isoformat()
            elif action == 'mark-past-due':
                subscriptions.mark_past_due(organization, reason)
            elif action == 'mark-paid':
                subscriptions.mark_paid(organization, reason, next_billing_date=data.get('next_billing_date'))
            elif action == 'suspend':
                subscriptions.suspend(organization, reason)
            elif action == 'reactivate':
                subscriptions.reactivate(organization, reason)
            elif action == 'cancel':
                subscriptions.cancel(organization, reason)
            if action != 'change-plan':
                changes['after'] = organization.subscription.status
            audit.record(audit_action, actor=actor, request=request, organization=organization,
                         target=organization.subscription, changes=changes, reason=reason)
    except InvalidTransition as exc:
        raise Conflict(str(exc))
    except ValueError as exc:
        raise ValidationError({'detail': str(exc)})
    return organization.subscription


def refresh_usage(organization, *, actor, request):
    with transaction.atomic():
        usage = compute_usage(organization)
        audit.record('organization.refresh_usage', actor=actor, request=request, organization=organization,
                     target=organization)
    return usage


# ── Cuentas de la corredora ──

def team_operation(organization, user, operation, *, reason, verification, actor, request):
    """Enlace de restablecimiento (con verificación), desactivar o activar una cuenta de la corredora."""
    if operation == 'reset-link':
        _justify(audit.USER_RESET_LINK, reason, verification)
        if not user.is_active:
            raise ValidationError({'detail': "La cuenta está desactivada: actívala antes de emitir un enlace."})
        with transaction.atomic():
            audit.record(audit.USER_RESET_LINK, actor=actor, request=request, organization=organization, target=user,
                         reason=reason, verification=verification, changes={'sent_to': user.email})
        return _link(user)
    if operation == 'deactivate':
        _justify(audit.USER_DEACTIVATE, reason)
        if user.role == RoleChoices.MASTER:
            raise ValidationError({'detail': "El titular no se desactiva: primero transfiere la titularidad."})
        assigned = user.assigned_properties.count()
        if assigned:
            noun = "propiedad" if assigned == 1 else "propiedades"
            raise ValidationError({'detail': f"Reasigna sus {assigned} {noun} antes de desactivarlo."})
        with transaction.atomic():
            user.is_active = False
            user.save(update_fields=['is_active'])
            audit.record(audit.USER_DEACTIVATE, actor=actor, request=request, organization=organization, target=user,
                         reason=reason)
        return {'is_active': False}
    # activate
    with transaction.atomic():
        Organization.objects.select_for_update().get(pk=organization.pk)
        if not user.is_active:
            check_user_quota(organization)
        user.is_active = True
        user.save(update_fields=['is_active'])
        audit.record('user.activate', actor=actor, request=request, organization=organization, target=user,
                     reason=reason)
    return {'is_active': True}
