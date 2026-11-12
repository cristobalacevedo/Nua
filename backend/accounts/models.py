from django.db import models
from django.db.models import Q
from django.contrib.auth.models import AbstractUser
from simple_history.models import HistoricalRecords

from core.utils import format_rut
from core.validators import rut_validator
from .timezones import DEFAULT_USER_TIMEZONE, validate_timezone_name


class RoleChoices(models.TextChoices):
    """Rol dentro de la corredora (plan, sección 4.2)."""
    MASTER = 'MASTER', 'Master'
    ADMIN = 'ADMIN', 'Admin'
    SUPERUSER = 'SUPERUSER', 'Superuser'
    USER = 'USER', 'User'
    GUEST = 'GUEST', 'Guest'


class PlatformRole(models.TextChoices):
    """Rol del staff de Nua en la consola de plataforma (plan, sección 4.7). Excluye tener corredora."""
    OWNER = 'OWNER', 'Owner'
    OPERATOR = 'OPERATOR', 'Operador'
    VIEWER = 'VIEWER', 'Lectura'


class User(AbstractUser):
    # AbstractUser already provides fields like username, email, password, first_name, last_name
    role = models.CharField(max_length=20, choices=RoleChoices.choices, default=RoleChoices.USER)
    # Zona horaria IANA del usuario: define qué día es "hoy" para él (ver accounts/timezones.py).
    timezone = models.CharField(max_length=64, default=DEFAULT_USER_TIMEZONE, validators=[validate_timezone_name])
    # Corredora a la que pertenece (una sola). La API de la corredora la exige; el staff no tiene.
    organization = models.ForeignKey('organizations.Organization', on_delete=models.PROTECT, null=True, blank=True,
                                     related_name='users')
    platform_role = models.CharField(max_length=20, choices=PlatformRole.choices, null=True, blank=True)
    # RUT de la persona, único dentro de su corredora (formato canónico).
    rut = models.CharField(max_length=20, blank=True, default='', validators=[rut_validator])
    updated_at = models.DateTimeField(auto_now=True)
    history = HistoricalRecords()

    class Meta(AbstractUser.Meta):
        constraints = [
            models.CheckConstraint(
                condition=Q(organization__isnull=True) | Q(platform_role__isnull=True),
                name='user_organization_or_platform_role',
            ),
            models.UniqueConstraint(
                fields=['organization', 'rut'], condition=~Q(rut=''), name='unique_user_rut_per_organization',
            ),
        ]

    def save(self, *args, **kwargs):
        if self.rut:
            self.rut = format_rut(self.rut)
        super().save(*args, **kwargs)

    def __str__(self):
        return self.username
