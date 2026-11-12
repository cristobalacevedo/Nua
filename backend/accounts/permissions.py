from rest_framework.permissions import BasePermission, SAFE_METHODS

from .models import RoleChoices

# Jerarquía de roles dentro de una corredora: un administrador solo gestiona usuarios y asigna
# roles de rango estrictamente menor al suyo. MASTER (y el superusuario de Django) está en la cima
# y puede gestionar a cualquiera de su misma corredora; las cuentas de otra corredora no las ve.
ROLE_RANK = {
    RoleChoices.GUEST: 0,
    RoleChoices.USER: 1,
    RoleChoices.SUPERUSER: 2,
    RoleChoices.ADMIN: 3,
    RoleChoices.MASTER: 4,
}
TOP_RANK = ROLE_RANK[RoleChoices.MASTER]

# Roles con permisos de administración: gestionan cuentas de otros usuarios y catálogos.
ADMIN_ROLES = {RoleChoices.MASTER, RoleChoices.ADMIN}


def role_rank(user) -> int:
    if getattr(user, "is_superuser", False):
        return TOP_RANK
    return ROLE_RANK.get(getattr(user, "role", None), 0)


def is_admin_role(user) -> bool:
    if not user or not user.is_authenticated:
        return False
    return user.is_superuser or user.role in ADMIN_ROLES


def can_manage_users(user) -> bool:
    return is_admin_role(user)


def same_organization(actor, target) -> bool:
    return actor.organization_id is not None and actor.organization_id == target.organization_id


def can_manage_target(actor, target) -> bool:
    # Los rangos valen dentro de la corredora: nadie gestiona cuentas de otra (tampoco el superusuario).
    if not can_manage_users(actor) or not same_organization(actor, target):
        return False
    rank = role_rank(actor)
    return rank == TOP_RANK or role_rank(target) < rank


def can_assign_role(actor, role) -> bool:
    if not can_manage_users(actor):
        return False
    rank = role_rank(actor)
    return rank == TOP_RANK or ROLE_RANK.get(role, 0) < rank


class IsAdminRoleOrReadOnly(BasePermission):
    """Lectura para cualquier usuario autenticado; escritura solo para MASTER, ADMIN o superusuario."""

    message = "Solo un administrador puede modificar los catálogos."

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return is_admin_role(request.user)


class UserAccessPolicy(BasePermission):
    """
    - Crear y eliminar usuarios: solo administradores (MASTER, ADMIN o superusuario).
    - Ver y editar: cada usuario accede a su propia cuenta; los administradores además
      ven a todos, pero solo modifican cuentas de rango inferior al suyo.
    - Nadie puede eliminar su propia cuenta.
    El queryset de la vista oculta las cuentas ajenas a quienes no son administradores.
    """

    message = "No tienes permisos para realizar esta acción sobre usuarios."

    SELF_SERVICE_ACTIONS = {"list", "retrieve", "update", "partial_update", "me", "change_password"}

    def has_permission(self, request, view):
        if view.action in self.SELF_SERVICE_ACTIONS:
            return True
        return can_manage_users(request.user)

    def has_object_permission(self, request, view, obj):
        if obj.pk == request.user.pk:
            if view.action == "destroy":
                self.message = "No puedes eliminar tu propia cuenta."
                return False
            return True
        if request.method in SAFE_METHODS:
            return True
        return can_manage_target(request.user, obj)
