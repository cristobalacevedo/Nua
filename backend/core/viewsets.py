from django.db import transaction
from django.db.models import ProtectedError
from rest_framework import status, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.permissions import IsAdminRoleOrReadOnly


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
    Datos maestros (países, regiones, comunas, bancos, tipos de cuenta y de propiedad):
    cualquier usuario autenticado los lee, pero solo un administrador los modifica.
    """

    permission_classes = [IsAuthenticated, IsAdminRoleOrReadOnly]
    pagination_class = None
