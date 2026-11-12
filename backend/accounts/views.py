from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework_simplejwt.views import TokenObtainPairView

from organizations.models import Organization
from organizations.plans import check_user_quota
from organizations.policies import ORGANIZATION_PERMISSIONS
from .permissions import UserAccessPolicy, can_manage_users
from .serializers import (
    ChangePasswordSerializer,
    CustomTokenObtainPairSerializer,
    ProfileSerializer,
    UserSerializer,
)

User = get_user_model()


class UserViewSet(viewsets.ModelViewSet):
    """
    Gestión de usuarios con control de acceso por rol (ver accounts/permissions.py), solo dentro de la
    corredora de quien pide. Quien no administra usuarios solo ve y edita su propia cuenta.
    """

    permission_classes = [*ORGANIZATION_PERMISSIONS, UserAccessPolicy]
    # Con la cuenta suspendida (solo lectura) igual se edita el perfil propio y se cambia la contraseña.
    allowed_when_read_only = ('me', 'change_password')

    def get_queryset(self):
        user = self.request.user
        queryset = (User.objects.filter(organization_id=user.organization_id)
                    .annotate(assigned_properties_count=Count('assigned_properties', distinct=True)).order_by('-id'))
        if can_manage_users(user):
            return queryset
        return queryset.filter(pk=user.pk)

    def perform_create(self, serializer):
        # La cuenta nueva queda en la corredora de quien la crea; nunca se elige desde el cliente.
        # El cupo de usuarios del plan se revisa con la corredora bloqueada (dos altas a la vez no lo pasan).
        with transaction.atomic():
            organization = Organization.objects.select_for_update().get(pk=self.request.user.organization_id)
            check_user_quota(organization)
            serializer.save(organization_id=organization.pk)

    def perform_destroy(self, instance):
        # Los datos son de la corredora: si alguien se va, su cartera se reasigna antes (plan, 4.5).
        assigned = instance.assigned_properties.count()
        if assigned:
            noun = "propiedad" if assigned == 1 else "propiedades"
            raise ValidationError({'detail': f"Reasigna sus {assigned} {noun} antes de eliminar la cuenta."})
        instance.delete()

    def _is_self_lookup(self):
        lookup = self.kwargs.get(self.lookup_url_kwarg or self.lookup_field)
        return lookup is not None and str(lookup) == str(self.request.user.pk)

    def get_serializer_class(self):
        if getattr(self, 'swagger_fake_view', False):
            return UserSerializer
        if self.action == 'me':
            return ProfileSerializer
        if self.action == 'change_password':
            return ChangePasswordSerializer
        if self._is_self_lookup() or not can_manage_users(self.request.user):
            return ProfileSerializer
        return UserSerializer

    @action(detail=False, methods=['get', 'patch'])
    def me(self, request):
        if request.method == 'GET':
            return Response(self.get_serializer(request.user).data)
        serializer = self.get_serializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @action(detail=False, methods=['get'])
    def agents(self, request):
        """
        Quiénes pueden tener propiedades a cargo (plan, 4.5): las cuentas activas de la corredora que no
        son invitados, con lo mínimo para los selectores de "corredor a cargo" y el filtro del Resumen.
        Lo ve todo el equipo, aunque no administre usuarios.
        """
        members = (User.objects.filter(organization_id=request.user.organization_id, is_active=True)
                   .exclude(role='GUEST').order_by('first_name', 'last_name', 'id'))
        return Response([{'id': u.id, 'full_name': u.get_full_name() or u.email, 'role': u.role} for u in members])

    @action(detail=False, methods=['post'], url_path='change-password')
    def change_password(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({'detail': 'Contraseña actualizada correctamente.'})


class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer
