"""
Ingreso a la consola en dos pasos (plan, sección 4.7), en api/backoffice/:

1. `auth/login/` (correo y contraseña) → un `mfa_token` firmado de 5 minutos y el paso siguiente:
   "mfa" si ya tiene MFA, o "enroll" si debe enrolarse primero.
2. `auth/mfa/` (código TOTP o de recuperación) → tokens de la consola. Si debe enrolarse,
   `auth/mfa/enroll/` sin código entrega el secreto y el QR; con el primer código, los códigos de
   recuperación (una sola vez) y los tokens.

`auth/refresh/` rota el refresh (sin pasar de 8 horas) y `auth/logout/` lo deja en la lista negra.
Login, MFA y enrolamiento tienen throttling: el sexto intento en un minuto responde 429.
Las vistas fijan su autenticación y permisos: los por defecto de DRF son los de la app de la corredora.
"""
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.models import update_last_login
from django.db import transaction
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError

from core.public_ids import get_by_public_id

from . import audit, mfa
from .authentication import BackofficeJWTAuthentication
from .permissions import IsStaff, staff_permissions
from .tokens import BackofficeRefreshToken, issue_tokens, make_mfa_token, read_mfa_token, rotate

User = get_user_model()

BAD_CREDENTIALS = {'detail': "Correo o contraseña incorrectos.", 'code': 'bad_credentials'}
EXPIRED_STEP = {'detail': "El ingreso venció o no es válido: vuelve a ingresar tu correo y contraseña.",
                'code': 'mfa_token_invalid'}
BAD_CODE = {'detail': "El código no es válido o ya se usó. Revisa la hora de tu teléfono y prueba con el siguiente.",
            'code': 'mfa_invalid'}
EXPIRED_SESSION = {'detail': "Tu sesión de la consola venció. Vuelve a ingresar.", 'code': 'token_not_valid'}


class LoginSerializer(serializers.Serializer):
    email = serializers.CharField()
    password = serializers.CharField(trim_whitespace=False)


class MfaSerializer(serializers.Serializer):
    mfa_token = serializers.CharField()
    code = serializers.CharField(required=False, allow_blank=True)
    recovery_code = serializers.CharField(required=False, allow_blank=True)


class RefreshSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class PublicAuthView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'backoffice_auth'


def _staff(uid):
    """La cuenta activa del staff con ese identificador público (el del token de MFA o el refresh)."""
    return get_by_public_id(User.objects.filter(is_active=True, platform_role__isnull=False), uid)


def _signed_in(request, user, **extra):
    update_last_login(None, user)
    audit.record(audit.AUTH_LOGIN, actor=user, request=request, target=user)
    return Response({**issue_tokens(user), **extra})


class LoginView(PublicAuthView):
    @extend_schema(tags=['backoffice'], responses=OpenApiTypes.OBJECT, request=LoginSerializer)
    def post(self, request):
        data = LoginSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        email = data.validated_data['email'].strip()
        user = authenticate(request, email=email, password=data.validated_data['password'])
        if user is None or not user.platform_role:
            # Mismo mensaje para un correo que no existe, una clave mala o una cuenta de corredora.
            target = User.objects.filter(email__iexact=email, platform_role__isnull=False).first()
            audit.record(audit.AUTH_LOGIN_FAILED, actor=target, request=request, changes={'email': email})
            return Response(BAD_CREDENTIALS, status=status.HTTP_401_UNAUTHORIZED)
        step = 'mfa' if mfa.has_confirmed_mfa(user) else 'enroll'
        return Response({'mfa_token': make_mfa_token(user, step), 'step': step})


class MfaView(PublicAuthView):
    @extend_schema(tags=['backoffice'], responses=OpenApiTypes.OBJECT, request=MfaSerializer)
    def post(self, request):
        data = MfaSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = _staff(read_mfa_token(data.validated_data['mfa_token'], 'mfa'))
        if user is None:
            return Response(EXPIRED_STEP, status=status.HTTP_401_UNAUTHORIZED)
        code, recovery = data.validated_data.get('code'), data.validated_data.get('recovery_code')
        if code and mfa.verify_code(user, code):
            return _signed_in(request, user)
        if recovery:
            left = mfa.use_recovery_code(user, recovery)
            if left is not None:
                audit.record(audit.AUTH_RECOVERY_CODE, actor=user, request=request, target=user,
                             changes={'remaining': left})
                return _signed_in(request, user, recovery_codes_left=left)
        audit.record(audit.AUTH_MFA_FAILED, actor=user, request=request, target=user)
        return Response(BAD_CODE, status=status.HTTP_400_BAD_REQUEST)


class EnrollView(PublicAuthView):
    @extend_schema(tags=['backoffice'], responses=OpenApiTypes.OBJECT, request=MfaSerializer)
    def post(self, request):
        data = MfaSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = _staff(read_mfa_token(data.validated_data['mfa_token'], 'enroll'))
        if user is None or mfa.has_confirmed_mfa(user):
            return Response(EXPIRED_STEP, status=status.HTTP_401_UNAUTHORIZED)
        code = data.validated_data.get('code')
        if not code:
            return Response(mfa.start_enrollment(user))
        codes = mfa.confirm_enrollment(user, code)
        if codes is None:
            audit.record(audit.AUTH_MFA_FAILED, actor=user, request=request, target=user, changes={'enrollment': True})
            return Response(BAD_CODE, status=status.HTTP_400_BAD_REQUEST)
        audit.record(audit.AUTH_MFA_ENROLL, actor=user, request=request, target=user)
        return _signed_in(request, user, recovery_codes=codes)


class RefreshView(PublicAuthView):
    throttle_classes = []

    @extend_schema(tags=['backoffice'], responses=OpenApiTypes.OBJECT, request=RefreshSerializer)
    def post(self, request):
        data = RefreshSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            refresh = BackofficeRefreshToken(data.validated_data['refresh'])
        except TokenError:
            return Response(EXPIRED_SESSION, status=status.HTTP_401_UNAUTHORIZED)
        if _staff(refresh.get('user_id')) is None:
            return Response(EXPIRED_SESSION, status=status.HTTP_401_UNAUTHORIZED)
        _, tokens = rotate(refresh)
        return Response(tokens)


class LogoutView(PublicAuthView):
    throttle_classes = []

    @extend_schema(tags=['backoffice'], responses=OpenApiTypes.OBJECT, request=RefreshSerializer)
    def post(self, request):
        try:
            refresh = BackofficeRefreshToken(request.data.get('refresh') or '')
        except TokenError:
            return Response({'detail': "Sesión cerrada."})  # ya no servía: el resultado es el mismo
        refresh.blacklist()
        user = _staff(refresh.get('user_id'))
        audit.record(audit.AUTH_LOGOUT, actor=user, request=request, target=user)
        return Response({'detail': "Sesión cerrada."})


class MeView(APIView):
    """Perfil del staff y lo que su rol le deja hacer en la consola (la interfaz no repite las reglas)."""

    authentication_classes = [BackofficeJWTAuthentication]
    permission_classes = [IsStaff]

    @extend_schema(tags=['backoffice'], responses=OpenApiTypes.OBJECT)
    def get(self, request):
        user = request.user
        return Response({
            'id': user.id, 'email': user.email, 'first_name': user.first_name, 'last_name': user.last_name,
            'platform_role': user.platform_role, 'timezone': user.timezone, 'last_login': user.last_login,
            'mfa_enabled': mfa.has_confirmed_mfa(user),
            'recovery_codes_left': mfa.recovery_codes_left(user),
            'permissions': staff_permissions(user),
        })


class StaffActivationSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(required=False, trim_whitespace=False)


INVALID_LINK = {'detail': "Este enlace ya no sirve: venció o ya se usó.", 'code': 'link_invalid'}


class StaffActivationCheckView(PublicAuthView):
    """POST auth/activate/check/ {uid, token}: a quién corresponde el enlace de una cuenta nueva del staff."""

    throttle_scope = 'activation'

    @extend_schema(tags=['backoffice'], responses=OpenApiTypes.OBJECT, request=StaffActivationSerializer)
    def post(self, request):
        from accounts.activation import expires_at, user_for

        user = user_for(request.data.get('uid'), request.data.get('token'), staff=True)
        if user is None:
            return Response(INVALID_LINK, status=status.HTTP_400_BAD_REQUEST)
        return Response({'email': user.email, 'first_name': user.first_name, 'platform_role': user.platform_role,
                         'expires_at': expires_at(request.data.get('token'))})


class StaffActivateView(PublicAuthView):
    """
    POST auth/activate/ {uid, token, new_password}: la cuenta nueva del staff fija su clave. Después
    ingresa por auth/login/ y se enrola en el MFA.
    """

    throttle_scope = 'activation'

    @extend_schema(tags=['backoffice'], responses=OpenApiTypes.OBJECT, request=StaffActivationSerializer)
    def post(self, request):
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError as DjangoValidationError

        from accounts.activation import user_for

        user = user_for(request.data.get('uid'), request.data.get('token'), staff=True)
        if user is None:
            return Response(INVALID_LINK, status=status.HTTP_400_BAD_REQUEST)
        password = request.data.get('new_password') or ''
        try:
            validate_password(password, user=user)
        except DjangoValidationError as exc:
            return Response({'new_password': list(exc.messages)}, status=status.HTTP_400_BAD_REQUEST)
        user.set_password(password)
        user.save(update_fields=['password'])
        return Response({'detail': "Tu contraseña quedó guardada. Ingresa a la consola y configura tu segundo factor.",
                         'email': user.email})


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(trim_whitespace=False)
    new_password = serializers.CharField(trim_whitespace=False)


class MeChangePasswordView(APIView):
    """POST me/change-password/ {current_password, new_password}: la clave del staff, con los validadores de Django."""

    authentication_classes = [BackofficeJWTAuthentication]
    permission_classes = [IsStaff]

    @extend_schema(tags=['backoffice'], request=ChangePasswordSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError as DjangoValidationError

        data = ChangePasswordSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = request.user
        if not user.check_password(data.validated_data['current_password']):
            return Response({'current_password': ["La contraseña actual no es correcta."]},
                            status=status.HTTP_400_BAD_REQUEST)
        new = data.validated_data['new_password']
        if new == data.validated_data['current_password']:
            return Response({'new_password': ["La nueva contraseña debe ser distinta de la actual."]},
                            status=status.HTTP_400_BAD_REQUEST)
        try:
            validate_password(new, user=user)
        except DjangoValidationError as exc:
            return Response({'new_password': list(exc.messages)}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            user.set_password(new)
            user.save(update_fields=['password'])
            audit.record('staff.change_password', actor=user, request=request, target=user)
        return Response({'detail': "Contraseña actualizada."})


class RecoveryCodesSerializer(serializers.Serializer):
    code = serializers.CharField()


class MeRecoveryCodesView(APIView):
    """POST me/recovery-codes/ {code}: 10 códigos de recuperación nuevos (se muestran una vez), con un código TOTP."""

    authentication_classes = [BackofficeJWTAuthentication]
    permission_classes = [IsStaff]

    @extend_schema(tags=['backoffice'], request=RecoveryCodesSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        data = RecoveryCodesSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        with transaction.atomic():
            codes = mfa.regenerate_recovery_codes(request.user, data.validated_data['code'])
            if codes is None:
                return Response(BAD_CODE, status=status.HTTP_400_BAD_REQUEST)
            audit.record('auth.recovery_codes', actor=request.user, request=request, target=request.user)
        return Response({'recovery_codes': codes})
