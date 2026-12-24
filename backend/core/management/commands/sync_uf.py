from django.core.management.base import BaseCommand, CommandError
from django.core.cache import cache
from django.utils import timezone

from core.uf_utils import get_uf_value, store_uf_value
from organizations.models import Organization
from organizations.rls import organization_context
from properties.uf_canon import refresh_uf_amounts


class Command(BaseCommand):
    help = ("Consulta la UF de hoy en las fuentes públicas y la guarda (RF06), y pone al día los "
            "montos de los contratos en UF de todas las corredoras (RF05). Pensado para un cron "
            "diario; sin él, la primera petición del día la obtiene igual.")

    def handle(self, *args, **options):
        today = timezone.localdate()
        value = get_uf_value()
        if value is None:
            raise CommandError("Ninguna fuente de la UF respondió; se mantiene el último valor guardado.")
        store_uf_value(today, value)
        cache.delete(f'uf_quote:{today.isoformat()}')
        for organization_id in Organization.objects.filter(purged_at__isnull=True).values_list('pk', flat=True):
            with organization_context(organization_id):
                refresh_uf_amounts(organization_id, today, force=True)
        self.stdout.write(self.style.SUCCESS(f"UF del {today.isoformat()}: {value}"))
