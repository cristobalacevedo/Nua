"""
Tokens de la consola (plan, sección 4.7). Tienen su propio `token_type`, así que un token de la consola
no sirve en la API de la corredora (que solo acepta "access") ni uno de la corredora en la consola: no
depende de que alguien recuerde revisarlo, es por construcción.

- Access de 15 minutos.
- Refresh de 8 horas como máximo: al rotar, el nuevo conserva el vencimiento del original y el anterior
  queda en la lista negra (token_blacklist). Cerrar sesión también lo agrega a la lista negra.
- El `mfa_token` del ingreso en dos pasos es un valor firmado de 5 minutos, no un JWT.
"""
from datetime import timedelta

from django.core import signing
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

MFA_TOKEN_SALT = 'backoffice.mfa'
MFA_TOKEN_MAX_AGE = 5 * 60


class BackofficeAccessToken(AccessToken):
    token_type = 'backoffice_access'
    lifetime = timedelta(minutes=15)


class BackofficeRefreshToken(RefreshToken):
    token_type = 'backoffice_refresh'
    lifetime = timedelta(hours=8)
    access_token_class = BackofficeAccessToken


def issue_tokens(user):
    refresh = BackofficeRefreshToken.for_user(user)
    refresh['role'] = user.platform_role
    return {'access': str(refresh.access_token), 'refresh': str(refresh)}


def rotate(refresh):
    """Un refresh nuevo con el mismo vencimiento que `refresh` (ya verificado), que pasa a la lista negra."""
    from django.contrib.auth import get_user_model

    user = get_user_model().objects.get(public_id=refresh['user_id'])
    new = BackofficeRefreshToken.for_user(user)
    new['role'] = user.platform_role
    new.payload['exp'] = refresh['exp']  # la sesión no se alarga más allá de 8 horas desde el ingreso
    refresh.blacklist()
    return user, {'access': str(new.access_token), 'refresh': str(new)}


def make_mfa_token(user, stage):
    """`stage`: "mfa" (ya enrolado) o "enroll" (debe enrolarse antes de entrar)."""
    return signing.dumps({'uid': str(user.public_id), 'stage': stage}, salt=MFA_TOKEN_SALT)


def read_mfa_token(value, stage):
    """El identificador público del usuario, o None si el token no es válido, venció o es de otra etapa."""
    try:
        data = signing.loads(value or '', salt=MFA_TOKEN_SALT, max_age=MFA_TOKEN_MAX_AGE)
    except signing.BadSignature:  # incluye SignatureExpired
        return None
    return data.get('uid') if data.get('stage') == stage else None
