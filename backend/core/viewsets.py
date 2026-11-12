from django.db import transaction
from django.db.models import ProtectedError
from rest_framework import status, viewsets
from rest_framework.permissions import SAFE_METHODS, BasePermission, IsAuthenticated
from rest_framework.response import Response

from accounts.permissions import IsAdminRoleOrReadOnly
from organizations.scoping import IsOrganizationMember


class ProtectedDestroyMixin:
    """Responde 400 con un mensaje claro en vez de un 500 cuando una FK PROTECT impide borrar."""

    protected_error_message = "No se puede eliminar porque tiene registros asociados."

    def destroy(self, request, *args, **kwargs):
        try:
            # Savepoint propio: si el borrado falla, se revierte solo esta operación y una
            # transacción exterior (ATOMIC_REQUESTS, tests) sigue siendo usable.
            with transaction.atomic():
                return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            return Response({"detail": self.protected_error_message}, status=status.HTTP_400_BAD_REQUEST)


class CatalogViewSet(ProtectedDestroyMixin, viewsets.ModelViewSet):
    """
    Datos maestros que la corredora puede ampliar (tipos de propiedad): cualquier usuario de la
    corredora los lee, pero solo un administrador los modifica.
    """

    permission_classes = [IsAuthenticated, IsOrganizationMember, IsAdminRoleOrReadOnly]
    pagination_class = None


class NuaCatalogReadOnly(BasePermission):
    message = "Este catálogo lo mantiene el equipo de Nua para todas las corredoras: aquí es de solo lectura."

    def has_permission(self, request, view):
        return request.method in SAFE_METHODS


class GlobalCatalogViewSet(CatalogViewSet):
    """
    Catálogos globales de Nua (países, regiones, comunas, bancos y tipos de cuenta), iguales para
    todas las corredoras: desde la API de la corredora solo se leen. Los edita el staff de Nua
    (por ahora en el admin de Django; después, desde la consola de plataforma).
    """

    permission_classes = [IsAuthenticated, IsOrganizationMember, NuaCatalogReadOnly]
