from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .permissions import can_assign_role

User = get_user_model()


def _run_password_validators(password, user):
    try:
        validate_password(password, user=user)
    except DjangoValidationError as exc:
        raise serializers.ValidationError({"password": list(exc.messages)})


class UserSerializer(serializers.ModelSerializer):
    """Serializer de administración: lo usan MASTER/ADMIN para gestionar otras cuentas."""

    password = serializers.CharField(write_only=True, required=False, trim_whitespace=False)

    class Meta:
        model = User
        fields = ('id', 'username', 'email', 'first_name', 'last_name', 'role', 'timezone', 'password')

    def _actor(self):
        request = self.context.get('request')
        return getattr(request, 'user', None)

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
    """Perfil propio: el usuario no puede cambiar su rol ni su nombre de usuario aquí."""

    class Meta:
        model = User
        fields = ('id', 'username', 'email', 'first_name', 'last_name', 'role', 'timezone')
        read_only_fields = ('id', 'username', 'role')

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
