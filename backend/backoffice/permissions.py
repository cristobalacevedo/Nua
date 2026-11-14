"""
Roles del staff en la consola (plan, sección 4.7):

| Rol       | Puede                                                                                   |
| OWNER     | todo: corredoras, suscripciones, límites, planes, staff y catálogos globales            |
| OPERATOR  | corredoras, suscripciones, límites, paso a jurídica, titularidad y cuentas de corredora |
| VIEWER    | solo lectura (RUT de personas naturales enmascarado)                                    |
"""
from rest_framework.permissions import SAFE_METHODS, BasePermission

from accounts.models import PlatformRole

WRITE_ROLES = {PlatformRole.OWNER, PlatformRole.OPERATOR}


def staff_permissions(user):
    role = user.platform_role
    return {
        'write': role in WRITE_ROLES,
        'manage_plans': role == PlatformRole.OWNER,
        'manage_staff': role == PlatformRole.OWNER,
        # Lectura ve el RUT de las corredoras persona natural enmascarado (Ley 21.719).
        'view_full_rut': role != PlatformRole.VIEWER,
    }


class IsStaff(BasePermission):
    message = "Esta cuenta no es del equipo de Nua."

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.platform_role)


class StaffCanWrite(BasePermission):
    """Lectura para todo el staff; escribir, Operador y Owner."""

    message = "Tu rol en la consola es de solo lectura."

    def has_permission(self, request, view):
        return request.method in SAFE_METHODS or request.user.platform_role in WRITE_ROLES


class IsOwner(BasePermission):
    message = "Solo un Owner puede hacer esto."

    def has_permission(self, request, view):
        return request.user.platform_role == PlatformRole.OWNER


# Permisos por defecto de las vistas de la consola, con su autenticación propia (BackofficeJWTAuthentication).
STAFF_PERMISSIONS = [IsStaff, StaffCanWrite]
