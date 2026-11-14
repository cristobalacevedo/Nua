"""
Uso de cada corredora (anexos/plan-consola-plataforma.md, sección 4.10): conteos sin datos personales
que la consola leerá de OrganizationUsage, nunca de las tablas de la cartera. Lo recalcula
`manage.py refresh_organization_usage` (cron en producción, sin Celery).
"""
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db.models import Max
from django.utils import timezone

from .models import OrganizationUsage
from .plans import storage_used_bytes
from .rls import organization_context


def compute_usage(organization, now=None):
    from properties.models import Property, Rental

    # Lee la cartera de esta corredora: con la RLS, solo dentro de su contexto.
    with organization_context(organization):
        now = now or timezone.now()
        properties = Property.objects.filter(organization=organization)
        users = get_user_model().objects.filter(organization=organization)
        values = {
            'active_properties': properties.filter(archived_at__isnull=True).count(),
            'archived_properties': properties.filter(archived_at__isnull=False).count(),
            'current_rentals': Rental.objects.filter(organization=organization, active=True).count(),
            'users': users.filter(is_active=True).count(),
            'active_users_30d': users.filter(is_active=True, last_login__gte=now - timedelta(days=30)).count(),
            'storage_bytes': storage_used_bytes(organization),
            'last_activity': users.aggregate(last=Max('last_login'))['last'],
            'computed_at': now,
        }
    usage, _ = OrganizationUsage.objects.update_or_create(organization=organization, defaults=values)
    return usage
