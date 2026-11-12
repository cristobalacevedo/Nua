"""
La corredora: el suscriptor de Nua (el "tenant" del SaaS). Ver anexos/plan-consola-plataforma.md, 4.1.

En el código se llama Organization y nunca "tenant", porque tenant ya significa arrendatario
(PersonType.TENANT, /api/tenants/). Es persona natural (un corredor independiente) o jurídica (una
empresa); ambas tienen RUT y domicilio. Toda la cartera (personas, propiedades, contratos, cuotas,
gastos, fotos y evaluaciones de riesgo) pertenece a una corredora y solo la ve esa corredora.
"""
from django.db import models
from django.db.models import Q

from accounts.timezones import DEFAULT_USER_TIMEZONE, validate_timezone_name
from core.models import Bank, BankAccountType, Town
from core.models_base import TimeStampedModel
from core.utils import format_rut
from core.validators import rut_validator


class OrganizationKind(models.TextChoices):
    NATURAL = 'natural', 'Persona natural'
    LEGAL = 'legal', 'Persona jurídica'


class PropertyAccess(models.TextChoices):
    """Qué propiedades ve un Corredor (plan, sección 4.5). Los demás roles ven siempre todas."""
    ALL = 'all', 'Todas las propiedades'
    ASSIGNED = 'assigned', 'Solo las propias'


class Organization(TimeStampedModel):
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

    phone = models.CharField(max_length=50, blank=True)
    email = models.EmailField(blank=True)
    billing_email = models.EmailField(blank=True)  # donde Nua envía los cobros
    # Zona por defecto de los usuarios nuevos de la corredora.
    timezone = models.CharField(max_length=64, default=DEFAULT_USER_TIMEZONE, validators=[validate_timezone_name])
    logo = models.ImageField(upload_to='organizations/', null=True, blank=True)
    # Lo eligen el titular y los administradores; en persona natural siempre es "todas".
    property_access = models.CharField(max_length=10, choices=PropertyAccess.choices, default=PropertyAccess.ALL)

    # Cuenta para recibir arriendos (aparece en comprobantes).
    bank = models.ForeignKey(Bank, on_delete=models.PROTECT, null=True, blank=True, related_name='+')
    bank_account_type = models.ForeignKey(BankAccountType, on_delete=models.PROTECT, null=True, blank=True, related_name='+')
    bank_account_number = models.CharField(max_length=100, blank=True)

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
        super().save(*args, **kwargs)

    @property
    def is_natural(self):
        return self.kind == OrganizationKind.NATURAL

    @property
    def user_limit(self):
        """Persona natural: un único usuario, su titular. Los límites de los planes llegan en la fase 3."""
        return 1 if self.is_natural else None

    @property
    def restricts_properties(self):
        return not self.is_natural and self.property_access == PropertyAccess.ASSIGNED

    @property
    def legal_display(self):
        """Nombre legal: razón social, o nombres y apellidos en persona natural."""
        return f"{self.first_names} {self.last_names}".strip() if self.is_natural else self.legal_name

    def __str__(self):
        return self.display_name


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
