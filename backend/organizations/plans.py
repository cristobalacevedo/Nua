"""
Límites y funciones del plan de cada corredora (anexos/plan-consola-plataforma.md, sección 4.6).

El límite efectivo es el ajuste de Nua en la corredora o, si no hay, el del plan
(Organization.property_limit, user_limit, storage_limit_mb). Se revisa con conteos en vivo al crear,
no con OrganizationUsage. Al alcanzarlo se responde 403 con código `plan_limit`, y una función que el
plan no incluye responde 403 con `plan_feature`: la interfaz muestra `detail` tal cual.
"""
from django.contrib.auth import get_user_model
from django.db.models import Sum
from rest_framework import status
from rest_framework.exceptions import APIException

MB = 1024 * 1024


class PlanLimitExceeded(APIException):
    status_code = status.HTTP_403_FORBIDDEN
    default_code = 'plan_limit'

    def __init__(self, message):
        super().__init__({'detail': message, 'code': self.default_code})


class PlanFeatureMissing(APIException):
    status_code = status.HTTP_403_FORBIDDEN
    default_code = 'plan_feature'

    def __init__(self, message):
        super().__init__({'detail': message, 'code': self.default_code})


def _source(organization, adjusted_field, start="Tu"):
    """'Tu plan Corredora' si el límite viene del plan; 'Tu cuenta' si es un ajuste de Nua."""
    plan = organization.plan
    if getattr(organization, adjusted_field) is None and plan is not None:
        return f"{start} plan {plan.name}"
    return f"{start} cuenta"


def format_storage(num_bytes):
    """'850 MB' o '1,98 GB', como en el mockup (coma decimal)."""
    mb = num_bytes / MB
    if mb >= 1024:
        return f"{mb / 1024:.2f}".rstrip('0').rstrip('.').replace('.', ',') + " GB"
    return f"{mb:.0f} MB" if mb >= 10 else f"{mb:.1f}".rstrip('0').rstrip('.').replace('.', ',') + " MB"


# ── Conteos en vivo ──

def active_property_count(organization):
    from properties.models import Property

    return Property.objects.filter(organization=organization, archived_at__isnull=True).count()


def active_user_count(organization):
    return get_user_model().objects.filter(organization=organization, is_active=True).count()


def storage_used_bytes(organization):
    """Fotos de propiedades, boletas de gastos y logo de la corredora."""
    from properties.models import Expense, PropertyImage

    photos = PropertyImage.objects.filter(organization=organization).aggregate(total=Sum('file_size'))['total'] or 0
    invoices = Expense.objects.filter(organization=organization).aggregate(total=Sum('file_size'))['total'] or 0
    return photos + invoices + (organization.logo_size or 0)


def usage_summary(organization):
    """Uso en vivo para la interfaz (api/users/me/): lo mismo que se compara con los límites."""
    from properties.models import Property

    archived = Property.objects.filter(organization=organization, archived_at__isnull=False).count()
    return {
        'properties': active_property_count(organization),
        'archived_properties': archived,
        'users': active_user_count(organization),
        'storage_bytes': storage_used_bytes(organization),
    }


# ── Revisiones al crear ──

def check_property_quota(organization):
    """Antes de crear o desarchivar una propiedad. Las archivadas no cuentan."""
    limit = organization.property_limit
    if limit is None:
        return
    used = active_property_count(organization)
    if used >= limit:
        raise PlanLimitExceeded(
            f"{_source(organization, 'max_properties')} permite {limit} propiedades y ya administras {used}. "
            "Archiva las que ya no administras (no cuentan para el límite) o escribe a Nua para ampliar el cupo."
        )


def check_user_quota(organization):
    """Antes de agregar un usuario en una persona jurídica (en natural, la API ya lo impide)."""
    limit = organization.user_limit
    if limit is None or organization.is_natural:
        return
    used = active_user_count(organization)
    if used >= limit:
        raise PlanLimitExceeded(
            f"{_source(organization, 'max_users')} permite {limit} usuarios y ya tienes {used} activos. "
            "Elimina la cuenta de alguien que ya no trabaje en la corredora o escribe a Nua para ampliar el cupo."
        )


def check_storage_quota(organization, incoming_bytes, freed_bytes=0):
    """Antes de guardar un archivo: `freed_bytes` es lo que libera el archivo que reemplaza."""
    limit_mb = organization.storage_limit_mb
    if limit_mb is None or not incoming_bytes:
        return
    used = storage_used_bytes(organization)
    if used - freed_bytes + incoming_bytes > limit_mb * MB:
        raise PlanLimitExceeded(
            f"El archivo no se subió: {_source(organization, 'max_storage_mb', start='tu')} permite "
            f"{format_storage(limit_mb * MB)} y usas {format_storage(used)}. Borra fotos o boletas que ya no "
            "necesites, o escribe a Nua para ampliar el espacio."
        )


def includes_risk(organization):
    """Sin suscripción (una corredora creada fuera de la consola) no se limita la función."""
    plan = organization.plan
    return plan is None or plan.includes_risk


def check_risk_feature(organization):
    if not includes_risk(organization):
        raise PlanFeatureMissing(
            f"Tu plan {organization.plan.name} no incluye la estimación de riesgo de atraso. "
            "Escribe a Nua para cambiar de plan."
        )
