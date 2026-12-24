from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower
from django.contrib.auth.models import AbstractUser
from django.utils import timezone
from simple_history.models import HistoricalRecords

from core.models_base import PublicIdModel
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


class User(PublicIdModel, AbstractUser):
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
    # Cuenta eliminada (remove): queda para saber quién hizo cada cambio (RF11), pero ya no existe para la app.
    deleted_at = models.DateTimeField(null=True, blank=True, editable=False)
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
            # Se ingresa con el correo (B11): obligatorio y único en toda la plataforma, sin mayúsculas.
            models.CheckConstraint(condition=~Q(email=''), name='user_email_required'),
            models.UniqueConstraint(Lower('email'), name='unique_user_email_ci'),
            # Un titular por corredora (plan, sección 4.2): solo cambia por transferencia.
            models.UniqueConstraint(fields=['organization'], condition=Q(role='MASTER'),
                                    name='one_titular_per_organization'),
        ]

    def save(self, *args, **kwargs):
        if self.rut:
            self.rut = format_rut(self.rut)
        self.email = (self.email or '').strip()
        # Persona natural: un único usuario, su titular (respaldo de la regla de la API).
        if self._state.adding and self.organization_id and self.organization.is_natural \
                and type(self).objects.filter(organization_id=self.organization_id).exists():
            raise ValueError("Una corredora persona natural tiene un solo usuario.")
        super().save(*args, **kwargs)

    def remove(self):
        """
        Elimina la cuenta sin borrar la fila: el historial y los registros que creó siguen diciendo quién fue.
        Conserva el nombre, deja libres el correo y el RUT (la persona puede volver a tener una cuenta) y no se
        puede ingresar con ella.
        """
        self.deleted_at = timezone.now()
        self.email = self.username = f'eliminada-{self.public_id}@nua.invalid'
        self.rut = ''
        self.is_active = False
        self.set_unusable_password()
        self.save()

    def __str__(self):
        return self.username
