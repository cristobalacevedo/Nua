from django.core.management.base import BaseCommand, CommandError
from django.core.cache import cache
from django.utils import timezone

from core.uf_utils import get_uf_value, store_uf_value


class Command(BaseCommand):
    help = ("Consulta la UF de hoy en las fuentes públicas y la guarda (RF06). Pensado para un cron "
            "diario; sin él, la primera petición del día la obtiene igual.")

    def handle(self, *args, **options):
        today = timezone.localdate()
        value = get_uf_value()
        if value is None:
            raise CommandError("Ninguna fuente de la UF respondió; se mantiene el último valor guardado.")
        store_uf_value(today, value)
        cache.delete(f'uf_quote:{today.isoformat()}')
        self.stdout.write(self.style.SUCCESS(f"UF del {today.isoformat()}: {value}"))
