"""
La corredora: el suscriptor de Nua (el "tenant" del SaaS). Ver anexos/plan-consola-plataforma.md, 4.1.

En el código se llama Organization y nunca "tenant", porque tenant ya significa arrendatario
(PersonType.TENANT, /api/tenants/). Es persona natural (un corredor independiente) o jurídica (una
empresa); ambas tienen RUT y domicilio. Toda la cartera (personas, propiedades, contratos, cuotas,
gastos, fotos y evaluaciones de riesgo) pertenece a una corredora y solo la ve esa corredora.
"""
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q

from accounts.timezones import DEFAULT_USER_TIMEZONE, validate_timezone_name
from core.fields import EncryptedCharField, EncryptedEmailField
from core.models import Bank, BankAccountType, Town
from core.models_base import PublicIdModel, TimeStampedModel
from core.utils import format_rut
from core.validators import rut_validator


class OrganizationKind(models.TextChoices):
    NATURAL = 'natural', 'Persona natural'
    LEGAL = 'legal', 'Persona jurídica'


class PropertyAccess(models.TextChoices):
    """Qué propiedades ve un Corredor (plan, sección 4.5). Los demás roles ven siempre todas."""
    ALL = 'all', 'Todas las propiedades'
    ASSIGNED = 'assigned', 'Solo las propias'


class Organization(PublicIdModel, TimeStampedModel):
    kind = models.CharField(max_length=10, choices=OrganizationKind.choices)
    # Identidad legal: el tipo y el RUT solo los cambia el staff de Nua (hoy, desde el admin de Django).
    rut = models.CharField(max_length=20, unique=True, validators=[rut_validator])
    display_name = models.CharField(max_length=255)  # nombre que ven los clientes
    # Persona natural
    first_names = models.CharField(max_length=255, blank=True)
    last_names = models.CharField(max_length=255, blank=True)
    # Persona jurídica
    legal_name = models.CharField(max_length=255, blank=True)  # razón social
    legal_representative_name = models.CharField(max_length=255, blank=True)
    legal_representative_rut = models.CharField(max_length=20, blank=True, validators=[rut_validator])
    # Giro: obligatorio en persona jurídica; en natural, solo si tiene inicio de actividades.
    business_activity = models.CharField(max_length=255, blank=True)

    # Domicilio (obligatorio en ambos tipos); la región sale de la comuna.
    street = models.CharField(max_length=255)
    street_number = models.CharField(max_length=50)
    unit = models.CharField(max_length=50, blank=True)
    town = models.ForeignKey(Town, on_delete=models.PROTECT, related_name='organizations')

    # Contacto y cuenta bancaria, cifrados en reposo (RNF01, core/fields.py).
    phone = EncryptedCharField(max_length=50, blank=True)
    email = EncryptedEmailField(blank=True)
    billing_email = EncryptedEmailField(blank=True)  # donde Nua envía los cobros
    # Zona por defecto de los usuarios nuevos de la corredora.
    timezone = models.CharField(max_length=64, default=DEFAULT_USER_TIMEZONE, validators=[validate_timezone_name])
    logo = models.ImageField(upload_to='organizations/', null=True, blank=True)
    # Lo eligen el titular y los administradores; en persona natural siempre es "todas".
    property_access = models.CharField(max_length=10, choices=PropertyAccess.choices, default=PropertyAccess.ALL)
    # Tamaño del logo en bytes: cuenta para el límite de almacenamiento (plan, sección 4.6).
    logo_size = models.PositiveBigIntegerField(default=0, editable=False)

    # Ajustes de Nua por sobre el plan (plan, sección 4.6). Nulo: lo que diga el plan. El de usuarios
    # no aplica a persona natural, que siempre tiene uno.
    max_properties = models.PositiveIntegerField(null=True, blank=True)
    max_users = models.PositiveIntegerField(null=True, blank=True, validators=[MinValueValidator(1)])
    max_storage_mb = models.PositiveIntegerField(null=True, blank=True)

    # Cuenta para recibir arriendos (aparece en comprobantes).
    bank = models.ForeignKey(Bank, on_delete=models.PROTECT, null=True, blank=True, related_name='+')
    bank_account_type = models.ForeignKey(BankAccountType, on_delete=models.PROTECT, null=True, blank=True, related_name='+')
    bank_account_number = EncryptedCharField(max_length=100, blank=True)

    # Avisos de pago por correo (RF12, notices/services.py): a los arrendatarios antes del vencimiento, que parte
    # apagado porque escribe a sus clientes en nombre de la corredora, y al corredor a cargo por las atrasadas.
    remind_tenants = models.BooleanField(default=False)
    notify_overdue = models.BooleanField(default=True)

    # Cuándo se suprimieron sus datos tras cancelar (manage.py purge_organization; plan, sección 5.3).
    purged_at = models.DateTimeField(null=True, blank=True, editable=False)

    class Meta:
        ordering = ('display_name', 'id')
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(kind=OrganizationKind.NATURAL, first_names__gt='', last_names__gt='')
                    | Q(kind=OrganizationKind.LEGAL, legal_name__gt='', business_activity__gt='',
                        legal_representative_name__gt='', legal_representative_rut__gt='')
                ),
                name='organization_fields_by_kind',
            ),
        ]

    def save(self, *args, **kwargs):
        # Formato canónico ("12.345.678-5"), igual que Person.
        self.rut = format_rut(self.rut)
        if self.legal_representative_rut:
            self.legal_representative_rut = format_rut(self.legal_representative_rut)
        self.logo_size = _file_size(self.logo)
        super().save(*args, **kwargs)

    @property
    def is_natural(self):
        return self.kind == OrganizationKind.NATURAL

    @property
    def subscription_or_none(self):
        """La suscripción, o None en una corredora creada fuera de la consola (p. ej. en un test)."""
        try:
            return self.subscription
        except Subscription.DoesNotExist:
            return None

    @property
    def plan(self):
        subscription = self.subscription_or_none
        return subscription.plan if subscription else None

    @property
    def user_limit(self):
        """Persona natural: un único usuario, su titular. En jurídica, el ajuste de Nua o el del plan."""
        if self.is_natural:
            return 1
        if self.max_users is not None:
            return self.max_users
        plan = self.plan
        return plan.max_users if plan else None

    @property
    def property_limit(self):
        if self.max_properties is not None:
            return self.max_properties
        plan = self.plan
        return plan.max_properties if plan else None

    @property
    def storage_limit_mb(self):
        if self.max_storage_mb is not None:
            return self.max_storage_mb
        plan = self.plan
        return plan.max_storage_mb if plan else None

    @property
    def restricts_properties(self):
        return not self.is_natural and self.property_access == PropertyAccess.ASSIGNED

    @property
    def legal_display(self):
        """Nombre legal: razón social, o nombres y apellidos en persona natural."""
        return f"{self.first_names} {self.last_names}".strip() if self.is_natural else self.legal_name

    def __str__(self):
        return self.display_name


def _file_size(field_file):
    """Tamaño en bytes de un archivo de un FileField/ImageField; 0 sin archivo o si ya no está en disco."""
    if not field_file:
        return 0
    try:
        return field_file.size or 0
    except (OSError, ValueError):
        return 0


class Plan(TimeStampedModel):
    """
    Plan de Nua para un tipo de corredora (plan, sección 4.6): precio en UF, límites y funciones.
    Nulo en un límite significa sin límite. Un plan con suscripciones no se borra: se retira de la
    oferta con is_offered.
    """

    code = models.SlugField(max_length=50, unique=True)
    name = models.CharField(max_length=100)
    organization_kind = models.CharField(max_length=10, choices=OrganizationKind.choices)
    price_uf = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(0)])
    max_properties = models.PositiveIntegerField(null=True, blank=True)
    # Solo persona jurídica: en natural el límite es siempre 1 (Organization.user_limit).
    max_users = models.PositiveIntegerField(null=True, blank=True, validators=[MinValueValidator(1)])
    max_storage_mb = models.PositiveIntegerField(null=True, blank=True)
    includes_risk = models.BooleanField(default=False)  # estimación de riesgo de atraso (/api/scoring/*)
    is_offered = models.BooleanField(default=True)

    class Meta:
        ordering = ('organization_kind', 'price_uf', 'name')

    def __str__(self):
        return f"{self.name} ({self.get_organization_kind_display()})"


class SubscriptionStatus(models.TextChoices):
    TRIAL = 'trial', 'En prueba'
    ACTIVE = 'active', 'Al día'
    PAST_DUE = 'past_due', 'Pago pendiente'
    SUSPENDED = 'suspended', 'Suspendida'
    CANCELLED = 'cancelled', 'Cancelada'


# Estado efectivo que no se guarda: una prueba cuya fecha ya pasó (sin Celery no hay tarea que la
# cambie). Se trata como suspendida, es decir, solo lectura, hasta que el staff actúe.
TRIAL_EXPIRED = 'trial_expired'


class Subscription(TimeStampedModel):
    """
    Suscripción de una corredora (una por corredora). Las transiciones viven en
    organizations/subscriptions.py, no en las vistas, para que la consola, los comandos y los tests
    usen la misma regla.
    """

    organization = models.OneToOneField(Organization, on_delete=models.CASCADE, related_name='subscription')
    plan = models.ForeignKey(Plan, on_delete=models.PROTECT, related_name='subscriptions')
    status = models.CharField(max_length=12, choices=SubscriptionStatus.choices, default=SubscriptionStatus.TRIAL)
    trial_ends_at = models.DateField(null=True, blank=True)
    next_billing_date = models.DateField(null=True, blank=True)
    # Desde cuándo está en el estado actual (p. ej. "pago pendiente desde el 3 de diciembre").
    status_changed_at = models.DateTimeField(null=True, blank=True)
    suspended_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    status_reason = models.TextField(blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=~Q(status=SubscriptionStatus.TRIAL) | Q(trial_ends_at__isnull=False),
                                   name='subscription_trial_has_end'),
        ]

    def effective_status(self, today):
        """El estado, salvo que una prueba vencida se informa como TRIAL_EXPIRED."""
        if self.status == SubscriptionStatus.TRIAL and self.trial_ends_at and self.trial_ends_at < today:
            return TRIAL_EXPIRED
        return self.status

    def __str__(self):
        return f"{self.organization} · {self.plan.name} · {self.get_status_display()}"


class OrganizationUsage(models.Model):
    """
    Uso de una corredora (plan, sección 4.10): conteos sin datos personales, para la consola. Lo
    calcula `manage.py refresh_organization_usage`; los límites se revisan con conteos en vivo.
    """

    organization = models.OneToOneField(Organization, on_delete=models.CASCADE, related_name='usage')
    active_properties = models.PositiveIntegerField(default=0)
    archived_properties = models.PositiveIntegerField(default=0)
    current_rentals = models.PositiveIntegerField(default=0)
    users = models.PositiveIntegerField(default=0)
    active_users_30d = models.PositiveIntegerField(default=0)
    storage_bytes = models.PositiveBigIntegerField(default=0)
    last_activity = models.DateTimeField(null=True, blank=True)
    computed_at = models.DateTimeField()

    def __str__(self):
        return f"Uso de {self.organization}"


def inherit_organization(instance, *relations):
    """
    Respaldo de integridad para los modelos de la cartera: si `instance` no tiene corredora, toma la
    del primer padre presente (p. ej. la cuota la del contrato), y exige que todos los padres sean de
    la misma corredora. La API ya lo impide (los campos FK solo aceptan registros de la corredora);
    esto cubre scripts, semillas y errores de programación.
    """
    for relation in relations:
        if getattr(instance, f'{relation}_id') is None:
            continue
        parent_org = getattr(instance, relation).organization_id
        if instance.organization_id is None:
            instance.organization_id = parent_org
        elif parent_org != instance.organization_id:
            raise ValueError(f"{type(instance).__name__}.{relation} pertenece a otra corredora.")
