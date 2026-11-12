from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from core.utils import format_rut
from .models import RoleChoices
from .permissions import can_assign_role, can_manage_target, can_manage_users, is_admin_role

User = get_user_model()


def _run_password_validators(password, user):
    try:
        validate_password(password, user=user)
    except DjangoValidationError as exc:
        raise serializers.ValidationError({"password": list(exc.messages)})


def _request_user(serializer):
    request = serializer.context.get('request')
    return getattr(request, 'user', None)


def _validate_member_rut(serializer, value):
    """RUT de la persona: formato canónico y único dentro de la corredora (vacío está permitido)."""
    value = (value or '').strip()
    if not value:
        return ''
    rut = format_rut(value)
    organization_id = getattr(serializer.instance, 'organization_id', None) or getattr(_request_user(serializer), 'organization_id', None)
    duplicates = User.objects.filter(organization_id=organization_id, rut=rut)
    if serializer.instance is not None:
        duplicates = duplicates.exclude(pk=serializer.instance.pk)
    if organization_id is not None and duplicates.exists():
        raise serializers.ValidationError("Ya hay una cuenta con este RUT en tu corredora.")
    return rut


class UserSerializer(serializers.ModelSerializer):
    """
    Serializer de administración: lo usan MASTER/ADMIN para gestionar otras cuentas (Equipo).
    `last_login` lo fija cada ingreso (SIMPLE_JWT UPDATE_LAST_LOGIN, B8) y `manageable` dice si
    quien consulta puede editar o eliminar la cuenta (`can_manage_target`; nunca la propia).
    """

    password = serializers.CharField(write_only=True, required=False, trim_whitespace=False)
    manageable = serializers.SerializerMethodField()

    class Meta:
        model = User
        # is_superuser: el superusuario de Django tiene el alcance de MASTER sea cual sea su rol.
        fields = ('id', 'username', 'email', 'first_name', 'last_name', 'rut', 'role', 'timezone', 'password',
                  'last_login', 'is_superuser', 'manageable')
        read_only_fields = ('last_login', 'is_superuser')

    def _actor(self):
        return _request_user(self)

    def validate_rut(self, value):
        return _validate_member_rut(self, value)

    def get_manageable(self, obj) -> bool:
        actor = self._actor()
        if actor is None or not actor.is_authenticated or actor.pk == obj.pk:
            return False
        return can_manage_target(actor, obj)

    def validate_role(self, value):
        actor = self._actor()
        # Sin request (uso interno, p. ej. scripts o tests de serializer) no hay actor que validar.
        if actor is not None and not can_assign_role(actor, value):
            raise serializers.ValidationError(
                f"No tienes permisos para asignar el rol {value}."
            )
        return value

    def validate(self, attrs):
        password = attrs.get('password')
        if self.instance is None and not password:
            raise serializers.ValidationError({"password": "La contraseña es obligatoria."})
        if password:
            candidate = self.instance or User(
                **{k: v for k, v in attrs.items() if k != 'password'}
            )
            _run_password_validators(password, candidate)
        return attrs

    def create(self, validated_data):
        password = validated_data.pop('password')
        return User.objects.create_user(password=password, **validated_data)

    def update(self, instance, validated_data):
        password = validated_data.pop('password', None)
        if password:
            instance.set_password(password)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)

        instance.save()
        return instance


class ProfileSerializer(serializers.ModelSerializer):
    """
    Perfil propio: el usuario no puede cambiar su rol ni su nombre de usuario aquí.
    `permissions` resume lo que su rol le deja hacer en Configuración (Equipo y Catálogos), con las
    mismas reglas de accounts/permissions.py, para que la interfaz no las repita.
    """

    permissions = serializers.SerializerMethodField()
    organization = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ('id', 'username', 'email', 'first_name', 'last_name', 'rut', 'role', 'timezone', 'last_login',
                  'is_superuser', 'permissions', 'organization')
        read_only_fields = ('id', 'username', 'role', 'last_login', 'is_superuser')

    def validate_rut(self, value):
        return _validate_member_rut(self, value)

    def get_organization(self, obj):
        """La corredora del usuario, para la cabecera y el menú de cuenta."""
        org = obj.organization
        if org is None:
            return None
        return {'id': org.id, 'kind': org.kind, 'display_name': org.display_name}

    def get_permissions(self, obj) -> dict:
        return {
            'manage_users': can_manage_users(obj),
            'manage_catalogs': is_admin_role(obj),
            # Datos de la corredora (Configuración > Corredora): titular y administradores.
            'manage_organization': is_admin_role(obj),
            'assignable_roles': [role for role in RoleChoices.values if can_assign_role(obj, role)],
        }

    def validate(self, attrs):
        # Rechazar explícitamente en vez de ignorar en silencio: si no, el cliente recibe 200
        # y cree que el cambio se aplicó.
        data = getattr(self, 'initial_data', {}) or {}
        errors = {}
        if 'password' in data:
            errors['password'] = "Para cambiar tu contraseña usa api/users/change-password/."
        if self.instance is not None and 'role' in data and data['role'] != self.instance.role:
            errors['role'] = "No puedes cambiar tu propio rol."
        if errors:
            raise serializers.ValidationError(errors)
        return attrs


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_current_password(self, value):
        user = self.context['request'].user
        if not user.check_password(value):
            raise serializers.ValidationError("La contraseña actual no es correcta.")
        return value

    def validate(self, attrs):
        if attrs['current_password'] == attrs['new_password']:
            raise serializers.ValidationError(
                {"new_password": "La nueva contraseña debe ser distinta de la actual."}
            )
        try:
            validate_password(attrs['new_password'], user=self.context['request'].user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"new_password": list(exc.messages)})
        return attrs

    def save(self, **kwargs):
        user = self.context['request'].user
        user.set_password(self.validated_data['new_password'])
        user.save()
        return user


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)

        # Add custom claims
        token['role'] = user.role
        token['username'] = user.username
        token['timezone'] = user.timezone

        return token
