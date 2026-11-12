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
# Reasignan el corredor a cargo de las propiedades: titular, administradores y supervisores.
ASSIGNER_ROLES = {RoleChoices.MASTER, RoleChoices.ADMIN, RoleChoices.SUPERUSER}

# En la interfaz (plan, sección 4.2): MASTER es el Titular y SUPERUSER, el Supervisor.
ROLE_LABELS = {
    RoleChoices.MASTER: 'Titular', RoleChoices.ADMIN: 'Administrador', RoleChoices.SUPERUSER: 'Supervisor',
    RoleChoices.USER: 'Corredor', RoleChoices.GUEST: 'Invitado',
}


def role_rank(user) -> int:
    if getattr(user, "is_superuser", False):
        return TOP_RANK
    return ROLE_RANK.get(getattr(user, "role", None), 0)


def is_admin_role(user) -> bool:
    if not user or not user.is_authenticated:
        return False
    return user.is_superuser or user.role in ADMIN_ROLES


def in_natural_organization(user) -> bool:
    organization = getattr(user, 'organization', None)
    return organization is not None and organization.is_natural


def can_manage_users(user) -> bool:
    # Una persona natural tiene un solo usuario: no hay equipo que administrar.
    return is_admin_role(user) and not in_natural_organization(user)


def can_assign_agents(user) -> bool:
    if not user or not user.is_authenticated or in_natural_organization(user):
        return False
    return user.is_superuser or user.role in ASSIGNER_ROLES


def can_write_portfolio(user) -> bool:
    """El Invitado (GUEST) solo lee la cartera; los demás roles la trabajan."""
    return bool(user and user.is_authenticated) and (user.is_superuser or user.role != RoleChoices.GUEST)


def is_titular(user) -> bool:
    return bool(user and user.is_authenticated) and user.role == RoleChoices.MASTER and user.organization_id is not None


def same_organization(actor, target) -> bool:
    return actor.organization_id is not None and actor.organization_id == target.organization_id


def can_manage_target(actor, target) -> bool:
    # Los rangos valen dentro de la corredora: nadie gestiona cuentas de otra (tampoco el superusuario).
    # El titular no se edita, desactiva ni elimina desde Equipo: solo cambia por transferencia.
    if not can_manage_users(actor) or not same_organization(actor, target) or target.role == RoleChoices.MASTER:
        return False
    rank = role_rank(actor)
    return rank == TOP_RANK or role_rank(target) < rank


def can_assign_role(actor, role) -> bool:
    # El rol de titular no se asigna: se transfiere (api/organization/transfer-ownership/).
    if not can_manage_users(actor) or role == RoleChoices.MASTER:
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

    SELF_SERVICE_ACTIONS = {"list", "retrieve", "update", "partial_update", "me", "change_password", "agents"}

    def has_permission(self, request, view):
        if view.action in self.SELF_SERVICE_ACTIONS:
            return True
        if view.action == "create" and in_natural_organization(request.user):
            self.message = ("Como corredor independiente (persona natural), tu cuenta tiene un solo usuario: tú. "
                            "Para sumar personas, tu corredora debe pasar a persona jurídica: escríbenos.")
            return False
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
