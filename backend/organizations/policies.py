"""
Acceso de la corredora según su suscripción y su plan (anexos/plan-consola-plataforma.md, sección 4.6).

- SubscriptionAccessPolicy va en DEFAULT_PERMISSION_CLASSES y en ORGANIZATION_PERMISSIONS (para las
  vistas que fijan sus propios permisos). Suspendida o con la prueba vencida: solo lectura, salvo lo
  que una vista declara en `allowed_when_read_only` (Mi cuenta y el cambio de contraseña). Cancelada:
  nada. Responde 403 con `code` (`organization_suspended` u `organization_cancelled`) para la interfaz.
- RiskFeaturePolicy: sin `includes_risk`, /api/scoring/* y crear evaluaciones responden 403
  `plan_feature`.
"""
from django.utils import timezone
from rest_framework.permissions import SAFE_METHODS, BasePermission, IsAuthenticated

from .models import Subscription, SubscriptionStatus as S
from .plans import includes_risk
from .scoping import IsOrganizationMember
from .subscriptions import CANCELLED_MESSAGE, READ_ONLY_MESSAGES, Access, access_for_status


def _organization(request):
    user = getattr(request, 'user', None)
    if user is None or not user.is_authenticated or user.organization_id is None:
        return None
    return user.organization


def _allowed_when_read_only(view):
    allowed = getattr(view, 'allowed_when_read_only', ())
    return allowed is True or getattr(view, 'action', None) in allowed


class SubscriptionAccessPolicy(BasePermission):
    message = {'detail': "La cuenta de la corredora está suspendida: solo lectura.", 'code': 'organization_suspended'}

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        if user is None or not user.is_authenticated or user.organization_id is None:
            return True  # IsOrganizationMember responde por las cuentas sin corredora
        # Una consulta liviana por petición, siempre la misma: el estado se lee de la base de datos y
        # no de lo que el objeto usuario tenga en caché.
        subscription = (Subscription.objects.filter(organization_id=user.organization_id)
                        .only('status', 'trial_ends_at').first())
        status = subscription.effective_status(timezone.localdate()) if subscription else None
        access = access_for_status(status)
        if access == Access.FULL:
            return True
        if access == Access.NONE:
            self.message = {'detail': CANCELLED_MESSAGE, 'code': 'organization_cancelled'}
            return False
        if request.method in SAFE_METHODS or _allowed_when_read_only(view):
            return True
        self.message = {'detail': READ_ONLY_MESSAGES.get(status, READ_ONLY_MESSAGES[S.SUSPENDED]),
                        'code': 'organization_suspended'}
        return False


class RiskFeaturePolicy(BasePermission):
    """La estimación de riesgo (evaluar y guardar) es una función del plan. Leer lo guardado, no."""

    def has_permission(self, request, view):
        organization = _organization(request)
        if organization is None or includes_risk(organization):
            return True
        # En las evaluaciones guardadas solo se limita crear: leer o borrar las anteriores sigue igual.
        if getattr(view, 'risk_feature_create_only', False) and request.method != 'POST':
            return True
        self.message = {
            'detail': f"Tu plan {organization.plan.name} no incluye la estimación de riesgo de atraso. "
                      "Escribe a Nua para cambiar de plan.",
            'code': 'plan_feature',
        }
        return False


# Para las vistas que fijan permission_classes: los permisos por defecto de la API de la corredora.
ORGANIZATION_PERMISSIONS = [IsAuthenticated, IsOrganizationMember, SubscriptionAccessPolicy]
