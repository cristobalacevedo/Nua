from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework_simplejwt.exceptions import InvalidToken
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer, TokenRefreshSerializer

from core.public_ids import PublicIdModelSerializer, public_id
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


class UserSerializer(PublicIdModelSerializer):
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
        from organizations.subscriptions import Access, organization_access

        actor = self._actor()
        if actor is None or not actor.is_authenticated or actor.pk == obj.pk:
            return False
        # Con la cuenta en solo lectura (suspendida o prueba vencida) no se edita a nadie.
        if actor.organization is not None and organization_access(actor.organization) != Access.FULL:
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


class ProfileSerializer(PublicIdModelSerializer):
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
        """
        La corredora del usuario, para la cabecera, el menú de cuenta y lo que la interfaz muestra:
        acceso según la suscripción (plan, sección 4.6), plan, límites efectivos y uso en vivo. Con eso
        se dibujan los avisos y los mensajes de límite sin repetir reglas en la interfaz.
        """
        from organizations.plans import includes_risk, usage_summary
        from organizations.subscriptions import Access, effective_status, organization_access, read_only_message

        org = obj.organization
        if org is None:
            return None
        access = organization_access(org)
        subscription = org.subscription_or_none
        today = timezone.localdate()
        summary = None
        if subscription is not None:
            status = effective_status(org, today)
            plan = subscription.plan
            summary = {
                'status': status,
                'trial_ends_at': subscription.trial_ends_at,
                'trial_days_left': (subscription.trial_ends_at - today).days if subscription.trial_ends_at else None,
                'next_billing_date': subscription.next_billing_date,
                'status_since': timezone.localdate(subscription.status_changed_at) if subscription.status_changed_at else None,
                'plan': {'code': plan.code, 'name': plan.name, 'includes_risk': plan.includes_risk,
                         # El precio, solo para quienes ven "Plan y uso" (titular y administradores).
                         'price_uf': str(plan.price_uf) if is_admin_role(obj) else None},
            }
        return {
            'id': public_id(org), 'kind': org.kind, 'display_name': org.display_name,
            'property_access': org.property_access,
            'access': access,
            'read_only_reason': read_only_message(org) if access == Access.READ_ONLY else None,
            'customer_since': timezone.localdate(org.created_at),
            'subscription': summary,
            'features': {'risk': includes_risk(org)},
            'limits': {'properties': org.property_limit, 'users': org.user_limit, 'storage_mb': org.storage_limit_mb},
            'usage': usage_summary(org),
        }

    def get_permissions(self, obj) -> dict:
        from organizations.scoping import sees_all_properties
        from organizations.subscriptions import Access, organization_access

        # Con la cuenta suspendida o la prueba vencida (solo lectura) nada se crea ni se edita; la API
        # igual lo impide (SubscriptionAccessPolicy). Equipo y Configuración siguen visibles.
        writable = obj.organization is None or organization_access(obj.organization) == Access.FULL
        return {
            # Equipo: titular y administradores de una persona jurídica.
            'manage_users': can_manage_users(obj),
            'manage_catalogs': is_admin_role(obj) and writable,
            # Datos de la corredora (Configuración > Corredora): titular y administradores.
            'manage_organization': is_admin_role(obj) and writable,
            # Plan y uso (Configuración): titular y administradores.
            'view_plan': is_admin_role(obj),
            'assignable_roles': [role for role in RoleChoices.values if writable and can_assign_role(obj, role)],
            # Solo el titular de una persona jurídica transfiere la titularidad.
            'transfer_ownership': is_titular(obj) and not in_natural_organization(obj) and writable,
            # Reasignar el corredor a cargo: titular, administradores y supervisores.
            'assign_agents': can_assign_agents(obj) and writable,
            # Crear y editar en la cartera: todos menos el Invitado.
            'write_portfolio': can_write_portfolio(obj) and writable,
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


class AppTokenRefreshSerializer(TokenRefreshSerializer):
    """Renovar la sesión. Un refresh de una cuenta que ya no existe es un 401, como cualquier token malo."""

    def validate(self, attrs):
        try:
            return super().validate(attrs)
        except (User.DoesNotExist, DjangoValidationError, ValueError):
            raise InvalidToken()


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    # Se ingresa con el correo (accounts.backends.EmailBackend): el cuerpo es {email, password}.
    username_field = 'email'

    @classmethod
    def get_token(cls, user):
        # Corredora cancelada: no se entrega token (y, como esto corre antes, no se fija last_login).
        from organizations.subscriptions import CANCELLED_MESSAGE, Access, organization_access

        # El staff de Nua ingresa por la consola (con MFA), nunca por la app de la corredora.
        if user.platform_role:
            raise PermissionDenied({'detail': "Esta cuenta es del equipo de Nua: ingresa desde la consola.",
                                    'code': 'staff_account'})
        if user.organization is not None and organization_access(user.organization) == Access.NONE:
            raise PermissionDenied({'detail': CANCELLED_MESSAGE, 'code': 'organization_cancelled'})
        token = super().get_token(user)

        # Add custom claims
        token['role'] = user.role
        token['username'] = user.username
        token['timezone'] = user.timezone

        return token
