from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from notices.services import email_configured, send_notices
from organizations.models import Organization
from organizations.rls import organization_context
from organizations.subscriptions import Access, organization_access


class Command(BaseCommand):
    help = ("Envía los recordatorios a los arrendatarios y los avisos de atraso a los corredores (RF12). Se puede "
            "correr de nuevo: cada cuota se avisa una vez. Lo corre la tarea diaria (manage.py daily).")

    def handle(self, *args, **options):
        today = timezone.localdate()
        total = {'reminders': 0, 'overdue': 0, 'failed': 0}
        for organization in Organization.objects.filter(purged_at__isnull=True).select_related('town').order_by('id'):
            if organization_access(organization, today) != Access.FULL:
                continue
            with organization_context(organization):
                for key, value in send_notices(organization, today).items():
                    total[key] += value
        if not email_configured():
            self.stdout.write(self.style.WARNING(
                "Sin cuenta de correo (EMAIL_HOST): solo quedaron los avisos dentro de Nua."))
        self.stdout.write(self.style.SUCCESS(
            f"{total['reminders']} recordatorio(s) y {total['overdue']} aviso(s) de atraso enviados."))
        if total['failed']:
            raise CommandError(f"{total['failed']} correo(s) no se pudieron enviar: se intentan mañana de nuevo.")
