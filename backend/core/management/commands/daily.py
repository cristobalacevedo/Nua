"""
Lo que Nua hace una vez al día: la UF y los contratos en UF, el uso de cada corredora y los avisos de pago.

    manage.py daily          una vez (para un cron)
    manage.py daily --loop   al partir y después todos los días a las DAILY_HOUR (8:00) de Chile: es el servicio
                             `scheduler` de docker-compose.prod.yml

Cada tarea es independiente: si una falla, las demás corren igual y el comando termina con error.
"""
import logging
import time
from datetime import datetime, timedelta

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import close_old_connections
from django.utils import timezone

logger = logging.getLogger(__name__)

# En orden: los avisos usan los montos con la UF de hoy.
TASKS = ('sync_uf', 'refresh_organization_usage', 'send_notices')


def seconds_until_next_run(now, hour):
    """Segundos hasta la próxima `hour` en la zona de `now` (mañana, si hoy ya pasó)."""
    target = now.replace(hour=hour, minute=0, second=0, microsecond=0)
    if target <= now:
        tomorrow = now.date() + timedelta(days=1)
        target = datetime(tomorrow.year, tomorrow.month, tomorrow.day, hour, tzinfo=now.tzinfo)
    return target.timestamp() - now.timestamp()


class Command(BaseCommand):
    help = "Tareas diarias: UF, uso de las corredoras y avisos de pago."

    def add_arguments(self, parser):
        parser.add_argument('--loop', action='store_true', help='Queda corriendo y repite todos los días.')

    def run_tasks(self):
        failed = []
        for task in TASKS:
            close_old_connections()
            try:
                call_command(task, stdout=self.stdout, stderr=self.stderr)
            except Exception as error:
                logger.exception('Falló la tarea diaria %s', task)
                failed.append(f'{task}: {error}')
        return failed

    def handle(self, *args, **options):
        failed = self.run_tasks()
        while options['loop']:
            time.sleep(seconds_until_next_run(timezone.localtime(), settings.DAILY_HOUR))
            self.run_tasks()
        if failed:
            raise CommandError(' · '.join(failed))
