from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from core.utils import format_rut
from .models import RoleChoices
from .permissions import (
    can_assign_agents, can_assign_role, can_manage_target, can_manage_users, can_write_portfolio,
    in_natural_organization, is_admin_role, is_titular,
)

User = get_user_model()


def _run_password_validators(password, user):
    try:
        validate_password(password, user=user)
    except DjangoValidationError as exc:
        raise serializers.ValidationError({"password": list(exc.messages)})


def _request_user(serializer):
    request = serializer.context.get('request')
    return getattr(request, 'user', None)


def _organization(serializer):
    instance = serializer.instance
    if instance is not None and instance.organization_id:
        return instance.organization
    return getattr(_request_user(serializer), 'organization', None)


def _validate_member_rut(serializer, value):
    """
    RUT de la persona: formato canónico y único dentro de la corredora. En persona natural, el único
    usuario es la misma persona: su RUT es el de la corredora.
    """
    value = (value or '').strip()
    if not value:
        return ''
    rut = format_rut(value)
    organization = _organization(serializer)
    if organization is None:
        return rut
    if organization.is_natural and rut != organization.rut:
        raise serializers.ValidationError("En una corredora persona natural, tu RUT es el de la corredora.")
    duplicates = User.objects.filter(organization=organization, rut=rut)
    if serializer.instance is not None:
        duplicates = duplicates.exclude(pk=serializer.instance.pk)
    if duplicates.exists():
        raise serializers.ValidationError("Ya hay una cuenta con este RUT en tu corredora.")
    return rut


def _validate_unique_email(serializer, value):
    """Con el correo se ingresa (B11): obligatorio y único en toda la plataforma, sin importar mayúsculas."""
    email = (value or '').strip()
    if not email:
        raise serializers.ValidationError("Falta el correo: con él se ingresa a Nua.")
    duplicates = User.objects.filter(email__iexact=email)
    if serializer.instance is not None:
        duplicates = duplicates.exclude(pk=serializer.instance.pk)
    if duplicates.exists():
        raise serializers.ValidationError("Ese correo ya está en uso en Nua. Usa otro.")
    return email


def _username_from_email(email):
    """El nombre de usuario es interno: se arma con el correo y se le agrega un sufijo si ya existe."""
    base = email.strip().lower()[:150]
    candidate, n = base, 1
    while User.objects.filter(username=candidate).exists():
        n += 1
        suffix = f"-{n}"
        candidate = base[:150 - len(suffix)] + suffix
    return candidate


class UserSerializer(serializers.ModelSerializer):
    """
    Serializer de administración: lo usan MASTER/ADMIN para gestionar otras cuentas (Equipo).
    `last_login` lo fija cada ingreso (SIMPLE_JWT UPDATE_LAST_LOGIN, B8) y `manageable` dice si
    quien consulta puede editar o eliminar la cuenta (`can_manage_target`; nunca la propia).
    """

    password = serializers.CharField(write_only=True, required=False, trim_whitespace=False)
    manageable = serializers.SerializerMethodField()
    # Propiedades a cargo (corredor a cargo, plan 4.5): con alguna, no se puede eliminar la cuenta.
    assigned_properties = serializers.SerializerMethodField()

    class Meta:
        model = User
        # is_superuser: el superusuario de Django tiene el alcance de MASTER sea cual sea su rol.
        # username es interno (se ingresa con el correo): se arma solo al crear la cuenta.
        fields = ('id', 'username', 'email', 'first_name', 'last_name', 'rut', 'role', 'timezone', 'password',
                  'last_login', 'is_superuser', 'manageable', 'assigned_properties')
        read_only_fields = ('username', 'last_login', 'is_superuser')
        extra_kwargs = {'email': {'required': True}}

    def _actor(self):
        return _request_user(self)

    def validate_rut(self, value):
        return _validate_member_rut(self, value)

    def validate_email(self, value):
        return _validate_unique_email(self, value)

    def get_assigned_properties(self, obj) -> int:
        count = getattr(obj, 'assigned_properties_count', None)  # anotado en UserViewSet
        return obj.assigned_properties.count() if count is None else count

    def get_manageable(self, obj) -> bool:
        actor = self._actor()
        if actor is None or not actor.is_authenticated or actor.pk == obj.pk:
            return False
        return can_manage_target(actor, obj)

    def validate_role(self, value):
        actor = self._actor()
        if value == RoleChoices.MASTER and (self.instance is None or self.instance.role != RoleChoices.MASTER):
            raise serializers.ValidationError(
                "El rol de titular no se asigna: el titular lo transfiere desde su cuenta."
            )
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
        if self.instance is None and not attrs.get('rut') and _organization(self) is not None:
            raise serializers.ValidationError({"rut": "Falta el RUT de la persona."})
        if password:
            candidate = self.instance or User(
                **{k: v for k, v in attrs.items() if k != 'password'}
            )
            _run_password_validators(password, candidate)
        return attrs

    def create(self, validated_data):
        password = validated_data.pop('password')
        validated_data.setdefault('username', _username_from_email(validated_data['email']))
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

    def validate_email(self, value):
        return _validate_unique_email(self, value)

    def get_organization(self, obj):
        """La corredora del usuario, para la cabecera, el menú de cuenta y lo que la interfaz muestra."""
        org = obj.organization
        if org is None:
            return None
        return {'id': org.id, 'kind': org.kind, 'display_name': org.display_name,
                'property_access': org.property_access}

    def get_permissions(self, obj) -> dict:
        from organizations.scoping import sees_all_properties

        return {
            # Equipo: titular y administradores de una persona jurídica.
            'manage_users': can_manage_users(obj),
            'manage_catalogs': is_admin_role(obj),
            # Datos de la corredora (Configuración > Corredora): titular y administradores.
            'manage_organization': is_admin_role(obj),
            'assignable_roles': [role for role in RoleChoices.values if can_assign_role(obj, role)],
            # Solo el titular de una persona jurídica transfiere la titularidad.
            'transfer_ownership': is_titular(obj) and not in_natural_organization(obj),
            # Reasignar el corredor a cargo: titular, administradores y supervisores.
            'assign_agents': can_assign_agents(obj),
            # Crear y editar en la cartera: todos menos el Invitado.
            'write_portfolio': can_write_portfolio(obj),
            # Con "solo las propias", el Corredor ve solo lo que tiene a su cargo.
            'see_all_properties': sees_all_properties(obj),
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
    # Se ingresa con el correo (accounts.backends.EmailBackend): el cuerpo es {email, password}.
    username_field = 'email'

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)

        # Add custom claims
        token['role'] = user.role
        token['username'] = user.username
        token['timezone'] = user.timezone

        return token
