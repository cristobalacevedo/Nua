"""
MFA del staff (plan, sección 4.7): TOTP (RFC 6238) con pyotp, secreto cifrado con Fernet y 10 códigos de
recuperación de un solo uso guardados con hash. Un código TOTP ya usado (mismo paso de 30 s o anterior)
se rechaza, aunque siga dentro de la ventana.
"""
import base64
import hashlib
import io
import secrets
import time

import pyotp
import segno
from cryptography.fernet import Fernet
from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.utils import timezone

from .models import RecoveryCode, StaffMFA

ISSUER = "Nua consola"
RECOVERY_CODES = 10
_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'  # sin 0/o ni 1/l/i, para dictarlos sin errores


def _fernet():
    key = settings.BACKOFFICE_MFA_KEY
    if not key:
        # Desarrollo y tests: una clave derivada de SECRET_KEY (backoffice.W001 avisa en producción).
        key = base64.urlsafe_b64encode(hashlib.sha256(f"backoffice-mfa:{settings.SECRET_KEY}".encode()).digest())
    return Fernet(key)


def encrypt(secret):
    return _fernet().encrypt(secret.encode()).decode()


def decrypt(token):
    return _fernet().decrypt(token.encode()).decode()


def _totp(mfa):
    return pyotp.TOTP(decrypt(mfa.secret_encrypted))


def start_enrollment(user):
    """
    Un secreto nuevo (reemplaza un enrolamiento sin confirmar). Devuelve el secreto, el URI otpauth y
    el QR en SVG para la app de autenticación. El secreto solo se muestra aquí.
    """
    secret = pyotp.random_base32()
    StaffMFA.objects.update_or_create(user=user, defaults={'secret_encrypted': encrypt(secret), 'confirmed_at': None,
                                                           'last_used_step': None})
    uri = pyotp.TOTP(secret).provisioning_uri(name=user.email, issuer_name=ISSUER)
    # Negro sobre blanco también en tema oscuro: las cámaras leen mejor el contraste clásico.
    # Con xmlns: la consola lo muestra como <img> (data:image/svg+xml), y un SVG sin el espacio de nombres no
    # se dibuja así (svg_inline() lo omite, porque está pensado para insertarlo en el HTML).
    buffer = io.BytesIO()
    segno.make(uri, error='m').save(buffer, kind='svg', xmldecl=False, svgns=True, scale=4, dark='#000', light='#fff')
    qr = buffer.getvalue().decode()
    return {'secret': secret, 'otpauth_uri': uri, 'qr_svg': qr}


def _accept_code(mfa, code):
    """Valida el código en la ventana de ±30 s y que su paso no se haya usado ya. Guarda el paso usado."""
    code = (code or '').strip().replace(' ', '')
    if not code.isdigit() or len(code) != 6:
        return False
    totp = _totp(mfa)
    current = int(time.time() // totp.interval)
    for step in (current, current - 1, current + 1):
        if secrets.compare_digest(totp.generate_otp(step), code):
            if mfa.last_used_step is not None and step <= mfa.last_used_step:
                return False  # ya usado (o uno anterior al último usado)
            mfa.last_used_step = step
            mfa.save(update_fields=['last_used_step'])
            return True
    return False


def _new_recovery_codes(mfa):
    mfa.recovery_codes.all().delete()
    codes = ['-'.join(''.join(secrets.choice(_ALPHABET) for _ in range(4)) for _ in range(2))
             for _ in range(RECOVERY_CODES)]
    RecoveryCode.objects.bulk_create([RecoveryCode(mfa=mfa, code_hash=make_password(code)) for code in codes])
    return codes


def confirm_enrollment(user, code):
    """Confirma el enrolamiento con un primer código. Devuelve los códigos de recuperación (una sola vez)."""
    with transaction.atomic():
        mfa = StaffMFA.objects.select_for_update().filter(user=user).first()
        if mfa is None or mfa.is_confirmed or not _accept_code(mfa, code):
            return None
        mfa.confirmed_at = timezone.now()
        mfa.save(update_fields=['confirmed_at'])
        return _new_recovery_codes(mfa)


def verify_code(user, code):
    with transaction.atomic():
        mfa = StaffMFA.objects.select_for_update().filter(user=user, confirmed_at__isnull=False).first()
        return mfa is not None and _accept_code(mfa, code)


def use_recovery_code(user, code):
    """Un código de recuperación sin usar, que queda usado. Devuelve cuántos quedan, o None si no sirve."""
    code = (code or '').strip().lower()
    with transaction.atomic():
        mfa = StaffMFA.objects.select_for_update().filter(user=user, confirmed_at__isnull=False).first()
        if mfa is None or not code:
            return None
        for recovery in mfa.recovery_codes.filter(used_at__isnull=True):
            if check_password(code, recovery.code_hash):
                recovery.used_at = timezone.now()
                recovery.save(update_fields=['used_at'])
                return mfa.recovery_codes.filter(used_at__isnull=True).count()
    return None


def has_confirmed_mfa(user):
    return StaffMFA.objects.filter(user=user, confirmed_at__isnull=False).exists()


def reset(user):
    """Quita el MFA: el próximo ingreso pasa por el enrolamiento (manage.py reset_staff_mfa)."""
    return StaffMFA.objects.filter(user=user).delete()[0] > 0


def regenerate_recovery_codes(user, code):
    """Códigos de recuperación nuevos (los anteriores dejan de servir), confirmando con un código TOTP."""
    if not verify_code(user, code):
        return None
    with transaction.atomic():
        mfa = StaffMFA.objects.select_for_update().get(user=user)
        return _new_recovery_codes(mfa)


def recovery_codes_left(user):
    mfa = StaffMFA.objects.filter(user=user, confirmed_at__isnull=False).first()
    return mfa.recovery_codes.filter(used_at__isnull=True).count() if mfa else 0
