from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError

from accounts.authentication import UserTimezoneJWTAuthentication
from .tokens import BackofficeAccessToken


class BackofficeJWTAuthentication(UserTimezoneJWTAuthentication):
    """
    Autenticación de la consola: solo acepta tokens `backoffice_access` y solo de cuentas del staff
    (`platform_role`). Un token de la app de la corredora responde 401 aquí, igual que uno alterado.
    """

    def get_validated_token(self, raw_token):
        try:
            return BackofficeAccessToken(raw_token)
        except TokenError as exc:
            raise InvalidToken({'detail': "Tu sesión de la consola no es válida o venció.", 'messages': [str(exc)]})

    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        if not user.platform_role:
            raise AuthenticationFailed("Esta cuenta no es del equipo de Nua.", code='not_staff')
        return user
