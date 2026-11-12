from django.core.management.base import BaseCommand

from organizations.models import Organization
from organizations.usage import compute_usage


class Command(BaseCommand):
    help = "Recalcula el uso de cada corredora (OrganizationUsage), que la consola lee sin tocar la cartera."

    def add_arguments(self, parser):
        parser.add_argument('--organization', type=int, help="Solo la corredora con este id.")

    def handle(self, *args, **options):
        organizations = Organization.objects.order_by('id')
        if options['organization']:
            organizations = organizations.filter(pk=options['organization'])
        total = 0
        for organization in organizations:
            usage = compute_usage(organization)
            total += 1
            self.stdout.write(
                f"{organization.display_name}: {usage.active_properties} propiedades "
                f"(+{usage.archived_properties} archivadas), {usage.users} usuarios, "
                f"{usage.storage_bytes / 1024 / 1024:.1f} MB"
            )
        self.stdout.write(self.style.SUCCESS(f"Uso actualizado en {total} corredora(s)."))
