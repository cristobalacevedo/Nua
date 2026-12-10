"""
Suprime los datos de una corredora cancelada que cumplió el plazo para exportar (organizations/retention.py).

    manage.py purge_organization <id o RUT>                          # muestra qué haría, sin tocar nada
    manage.py purge_organization <id o RUT> --reason "…" --confirm "<nombre de la corredora>"

Sin --confirm (o con un nombre distinto) solo muestra el resumen. Queda en la auditoría como
`organization.purge`, con el motivo y las cifras.
"""
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from backoffice.audit import MissingJustification
from core.utils import format_rut
from organizations.models import Organization
from organizations.retention import PurgeNotAllowed, check_purgeable, purge_available_on, purge_organization, purge_summary

LABELS = {
    'risk_assessments_deleted': "Evaluaciones de riesgo que se borran",
    'photos_deleted': "Fotos que se borran",
    'invoices_deleted': "Boletas que se borran (el gasto queda)",
    'statements_deleted': "Cartolas de la conciliación que se borran (las cuotas siguen pagadas)",
    'people_deleted': "Personas sin contratos ni propiedades que se borran",
    'people_anonymized': "Personas que quedan sin contacto ni cuenta bancaria",
    'users_anonymized': "Cuentas de usuario que se anonimizan",
    'properties_kept': "Propiedades que se conservan",
    'rentals_kept': "Contratos que se conservan",
    'payments_kept': "Cuotas que se conservan",
    'expenses_kept': "Gastos que se conservan",
}


class Command(BaseCommand):
    help = "Suprime los datos de una corredora cancelada que cumplió el plazo para exportar."

    def add_arguments(self, parser):
        parser.add_argument('organization', help="Id o RUT de la corredora.")
        parser.add_argument('--reason', default='', help="Motivo (queda en la auditoría).")
        parser.add_argument('--confirm', default='', help="El nombre de la corredora, para confirmar.")

    def handle(self, *args, organization, reason, confirm, **options):
        org = self._organization(organization)
        try:
            check_purgeable(org)
        except PurgeNotAllowed as exc:
            raise CommandError(f"{org.display_name}: {exc}")
        available_on = purge_available_on(org)
        self.stdout.write(f"{org.display_name} (RUT {org.rut}) · cancelada; el plazo terminó el "
                          f"{timezone.localdate(available_on):%d-%m-%Y}.")
        summary = purge_summary(org)
        for key, label in LABELS.items():
            self.stdout.write(f"  {label}: {summary[key]}")
        if confirm.strip().casefold() != org.display_name.strip().casefold():
            self.stdout.write("Nada cambió. Para suprimir, repite con --reason y --confirm con el nombre de la corredora.")
            return
        try:
            purge_organization(org, reason=reason)
        except (PurgeNotAllowed, MissingJustification) as exc:
            raise CommandError(str(exc))
        self.stdout.write(self.style.SUCCESS(f"Datos de {org.display_name} suprimidos. Quedó en la auditoría."))

    def _organization(self, value):
        org = Organization.objects.filter(pk=int(value)).first() if value.isdigit() else None
        org = org or Organization.objects.filter(rut=format_rut(value)).first()
        if org is None:
            raise CommandError(f"No existe la corredora «{value}».")
        return org
