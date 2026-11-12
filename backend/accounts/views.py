from django.contrib.auth import get_user_model
from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework_simplejwt.views import TokenObtainPairView

from organizations.scoping import IsOrganizationMember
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

    permission_classes = [permissions.IsAuthenticated, IsOrganizationMember, UserAccessPolicy]

    def get_queryset(self):
        user = self.request.user
        queryset = User.objects.filter(organization_id=user.organization_id).order_by('-id')
        if can_manage_users(user):
            return queryset
        return queryset.filter(pk=user.pk)

    def perform_create(self, serializer):
        # La cuenta nueva queda en la corredora de quien la crea; nunca se elige desde el cliente.
        serializer.save(organization_id=self.request.user.organization_id)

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

    @action(detail=False, methods=['post'], url_path='change-password')
    def change_password(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({'detail': 'Contraseña actualizada correctamente.'})


class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer
