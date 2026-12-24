from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from core.public_ids import PublicIdLookupMixin, parse_public_id, public_id
from organizations.models import Organization
from organizations.plans import check_user_quota
from organizations.policies import ORGANIZATION_PERMISSIONS
from . import activation
from .models import RoleChoices
from .permissions import UserAccessPolicy, can_manage_users
from .serializers import (
    AppTokenRefreshSerializer,
    ChangePasswordSerializer,
    CustomTokenObtainPairSerializer,
    ProfileSerializer,
    UserSerializer,
)

User = get_user_model()


def revoke_sessions(user):
    """Anula los refresh vigentes de la cuenta: sus sesiones terminan cuando venza su access (15 minutos)."""
    open_tokens = OutstandingToken.objects.filter(user=user, expires_at__gt=timezone.now(), blacklistedtoken__isnull=True)
    BlacklistedToken.objects.bulk_create([BlacklistedToken(token=token) for token in open_tokens],
                                         ignore_conflicts=True)


class UserViewSet(PublicIdLookupMixin, viewsets.ModelViewSet):
    """
    Gestión de usuarios con control de acceso por rol (ver accounts/permissions.py), solo dentro de la
    corredora de quien pide. Quien no administra usuarios solo ve y edita su propia cuenta.
    """

    permission_classes = [*ORGANIZATION_PERMISSIONS, UserAccessPolicy]
    # Las cuentas se nombran por su identificador público: /api/users/<uuid>/ (PublicIdLookupMixin).
    # Con la cuenta suspendida (solo lectura) igual se edita el perfil propio y se cambia la contraseña.
    allowed_when_read_only = ('me', 'change_password')

    def get_queryset(self):
        user = self.request.user
        queryset = (User.objects.filter(organization_id=user.organization_id, deleted_at__isnull=True)
                    .annotate(assigned_properties_count=Count(
                        'assigned_properties', filter=Q(assigned_properties__deleted_at__isnull=True), distinct=True))
                    .order_by('-id'))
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
        instance.remove()  # la fila queda: el historial dice quién hizo cada cambio (RF11)
        revoke_sessions(instance)

    def _is_self_lookup(self):
        lookup = parse_public_id(self.kwargs.get(self.lookup_url_kwarg or self.lookup_field))
        return lookup is not None and lookup == self.request.user.public_id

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
        return Response([{'id': public_id(u), 'full_name': u.get_full_name() or u.email, 'role': u.role}
                         for u in members])

    @action(detail=False, methods=['post'], url_path='change-password')
    def change_password(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        # Las demás sesiones se cierran (DEF-20); esta sigue, con tokens nuevos.
        revoke_sessions(user)
        refresh = CustomTokenObtainPairSerializer.get_token(user)
        return Response({'detail': 'Contraseña actualizada correctamente.',
                         'access': str(refresh.access_token), 'refresh': str(refresh)})


class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer


class AppTokenRefreshView(TokenRefreshView):
    serializer_class = AppTokenRefreshSerializer


class ActivationSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(required=False, trim_whitespace=False)


INVALID_LINK = {'detail': "Este enlace ya no sirve: venció o ya se usó.", 'code': 'link_invalid'}


class ActivationCheckView(APIView):
    """
    POST api/auth/activate/check/ {uid, token}: a quién corresponde el enlace, para que la página
    /activar salude a la persona antes de pedirle la contraseña. Público, con throttling. Por POST,
    para que el token no quede en la URL.
    """

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'activation'

    @extend_schema(request=ActivationSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        user = activation.user_for(request.data.get('uid'), request.data.get('token'))
        if user is None:
            return Response(INVALID_LINK, status=status.HTTP_400_BAD_REQUEST)
        organization = user.organization
        titular = organization.users.filter(role=RoleChoices.MASTER).first() if organization else None
        return Response({
            'mode': 'activate' if activation.is_activation(user) else 'reset',
            'email': user.email,
            'first_name': user.first_name,
            'role': user.role,
            'organization': organization.display_name if organization else None,
            # Quién le dio acceso ("Carla Fuentes te dio acceso a…"), si no es la misma persona.
            'titular': (titular.get_full_name() or titular.email) if titular and titular.pk != user.pk else None,
            'expires_at': activation.expires_at(request.data.get('token')),
        })


class ActivateView(APIView):
    """
    POST api/auth/activate/ {uid, token, new_password}: activa la cuenta o restablece la contraseña
    (plan de la consola, 4.8). Aplica los validadores de contraseña de Django; al guardar, el enlace
    deja de servir. Público, con throttling.
    """

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'activation'

    @extend_schema(request=ActivationSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        user = activation.user_for(request.data.get('uid'), request.data.get('token'))
        if user is None:
            return Response(INVALID_LINK, status=status.HTTP_400_BAD_REQUEST)
        password = request.data.get('new_password') or ''
        try:
            validate_password(password, user=user)
        except DjangoValidationError as exc:
            return Response({'new_password': list(exc.messages)}, status=status.HTTP_400_BAD_REQUEST)
        user.set_password(password)
        user.save(update_fields=['password'])
        return Response({'detail': "Tu contraseña quedó guardada. Ya puedes ingresar con tu correo.", 'email': user.email})
