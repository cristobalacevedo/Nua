"""
Auditoría de la consola (plan, sección 4.9): `record()` escribe una entrada con el actor, su rol en ese
momento, la acción, el objeto, los cambios, el motivo y el medio de verificación de identidad.

Las acciones sensibles exigen motivo; las que entregan acceso a una cuenta (enlace de restablecimiento,
transferir la titularidad, cambiar el correo del titular) exigen además el medio de verificación
(sección 4.8). Una entrada sin lo que exige lanza MissingJustification, antes de que la acción ocurra.
"""
from .models import AuditEntry

# Ingresos a la consola.
AUTH_LOGIN = 'auth.login'
AUTH_LOGIN_FAILED = 'auth.login_failed'
AUTH_MFA_FAILED = 'auth.mfa_failed'
AUTH_MFA_ENROLL = 'auth.mfa_enroll'
AUTH_RECOVERY_CODE = 'auth.recovery_code_used'
AUTH_LOGOUT = 'auth.logout'
# Staff.
STAFF_CREATE = 'staff.create'
STAFF_RESET_MFA = 'staff.reset_mfa'
# Cuentas de una corredora.
USER_RESET_LINK = 'user.reset_link'
USER_DEACTIVATE = 'user.deactivate'
USER_CHANGE_TITULAR_EMAIL = 'user.change_titular_email'
# Corredoras y suscripciones (fase 5).
ORGANIZATION_CREATE = 'organization.create'
ORGANIZATION_UPDATE = 'organization.update'
ORGANIZATION_LIMITS = 'organization.limits'
ORGANIZATION_CONVERT = 'organization.convert'
ORGANIZATION_TRANSFER_OWNERSHIP = 'organization.transfer_ownership'
ORGANIZATION_PURGE = 'organization.purge'
SUBSCRIPTION_SUSPEND = 'subscription.suspend'
SUBSCRIPTION_CANCEL = 'subscription.cancel'
SUBSCRIPTION_CHANGE_PLAN_DOWN = 'subscription.change_plan_down'

REASON_REQUIRED = {
    STAFF_RESET_MFA, USER_RESET_LINK, USER_DEACTIVATE, USER_CHANGE_TITULAR_EMAIL, ORGANIZATION_LIMITS,
    ORGANIZATION_CONVERT, ORGANIZATION_TRANSFER_OWNERSHIP, ORGANIZATION_PURGE, SUBSCRIPTION_SUSPEND, SUBSCRIPTION_CANCEL,
    SUBSCRIPTION_CHANGE_PLAN_DOWN,
}
VERIFICATION_REQUIRED = {USER_RESET_LINK, USER_CHANGE_TITULAR_EMAIL, ORGANIZATION_TRANSFER_OWNERSHIP}


class MissingJustification(ValueError):
    """La acción exige motivo o verificación de identidad y no los trae."""


def require_justification(action, reason='', verification=''):
    """Revisa antes de actuar que vengan el motivo y la verificación que la acción exige."""
    if action in REASON_REQUIRED and not (reason or '').strip():
        raise MissingJustification("Indica el motivo.")
    if action in VERIFICATION_REQUIRED and not (verification or '').strip():
        raise MissingJustification("Indica cómo verificaste la identidad de la persona.")


def client_ip(request):
    """La IP de quien pide. Detrás de nginx (fase 7), la que pone en X-Real-IP."""
    if request is None:
        return None
    return request.META.get('HTTP_X_REAL_IP') or request.META.get('REMOTE_ADDR') or None


def record(action, *, actor=None, request=None, organization=None, target=None, target_type='', target_id='',
           changes=None, reason='', verification=''):
    require_justification(action, reason, verification)
    if target is not None:
        target_type = target_type or target._meta.label
        target_id = target_id or str(target.pk)
    return AuditEntry.objects.create(
        actor=actor if actor is not None and actor.pk else None,
        actor_role=getattr(actor, 'platform_role', None) or '',
        action=action,
        organization=organization,
        target_type=target_type,
        target_id=str(target_id or ''),
        changes=changes or {},
        reason=(reason or '').strip(),
        verification=(verification or '').strip(),
        ip=client_ip(request),
        user_agent=(request.META.get('HTTP_USER_AGENT', '') if request is not None else '')[:255],
    )
