"""
Consola de plataforma (anexos/plan-consola-plataforma.md, secciones 4.7 y 4.9): el MFA del staff de Nua
y la auditoría de lo que hace en la consola.
"""
from django.conf import settings
from django.db import models


class StaffMFA(models.Model):
    """
    Segundo factor del staff (TOTP, RFC 6238). El secreto se guarda cifrado con Fernet
    (BACKOFFICE_MFA_KEY) y `last_used_step` impide usar dos veces el mismo código.
    """

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='staff_mfa')
    secret_encrypted = models.TextField()
    # Nulo mientras el enrolamiento no se confirma con un primer código.
    confirmed_at = models.DateTimeField(null=True, blank=True)
    last_used_step = models.BigIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = 'MFA del staff'
        verbose_name_plural = 'MFA del staff'

    @property
    def is_confirmed(self):
        return self.confirmed_at is not None

    def __str__(self):
        return f"MFA de {self.user}"


class RecoveryCode(models.Model):
    """Código de recuperación de un solo uso, guardado con hash (como una contraseña)."""

    mfa = models.ForeignKey(StaffMFA, on_delete=models.CASCADE, related_name='recovery_codes')
    code_hash = models.CharField(max_length=128)
    used_at = models.DateTimeField(null=True, blank=True)


class AuditQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise PermissionError("La auditoría solo agrega entradas: no se edita.")

    def delete(self):
        raise PermissionError("La auditoría solo agrega entradas: no se borra.")


class AuditEntry(models.Model):
    """
    Registro de la consola (plan, sección 4.9). Se escribe en la misma transacción que la acción, salvo
    los ingresos fallidos. Solo se agregan entradas: save() rechaza actualizaciones y delete() no
    existe; en la fase 7, además, REVOKE UPDATE, DELETE al rol de la app.
    """

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    # Nulo: lo hizo un comando de manage.py (p. ej. create_staff) o un ingreso que no llegó a identificar a nadie.
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True,
                              related_name='audit_entries')
    actor_role = models.CharField(max_length=20, blank=True)  # copia del rol en ese momento
    action = models.CharField(max_length=64, db_index=True)
    organization = models.ForeignKey('organizations.Organization', on_delete=models.PROTECT, null=True, blank=True,
                                     related_name='audit_entries')
    target_type = models.CharField(max_length=64, blank=True)
    target_id = models.CharField(max_length=64, blank=True)
    changes = models.JSONField(default=dict, blank=True)  # antes y después, sin secretos
    reason = models.TextField(blank=True)
    verification = models.TextField(blank=True)  # medio de verificación de identidad, cuando aplica
    ip = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=255, blank=True)

    objects = AuditQuerySet.as_manager()

    class Meta:
        ordering = ('-created_at', '-id')
        indexes = [models.Index(fields=['organization', '-created_at'], name='audit_org_created_idx')]
        verbose_name = 'entrada de auditoría'
        verbose_name_plural = 'auditoría de la consola'

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise PermissionError("La auditoría solo agrega entradas: no se edita.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise PermissionError("La auditoría solo agrega entradas: no se borra.")

    def __str__(self):
        return f"{self.created_at:%Y-%m-%d %H:%M} · {self.action}"
