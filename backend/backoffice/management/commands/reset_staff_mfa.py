"""
Quita el MFA de una cuenta del staff, por ejemplo si el único Owner perdió su teléfono (plan, sección
4.7). En su próximo ingreso a la consola vuelve a enrolarse. Queda en la auditoría, con el motivo.

    manage.py reset_staff_mfa --email owner@nua.cl --reason "Perdió el teléfono; verificado en persona"
"""
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from backoffice import audit, mfa


class Command(BaseCommand):
    help = "Quita el MFA de una cuenta del staff: en su próximo ingreso se enrola de nuevo."

    def add_arguments(self, parser):
        parser.add_argument('--email', required=True)
        parser.add_argument('--reason', required=True)

    def handle(self, *args, email, reason, **options):
        user = get_user_model().objects.filter(email__iexact=email.strip(), platform_role__isnull=False).first()
        if user is None:
            raise CommandError(f"No hay una cuenta del staff con el correo {email}.")
        try:
            audit.require_justification(audit.STAFF_RESET_MFA, reason)
        except audit.MissingJustification as exc:
            raise CommandError(str(exc))
        with transaction.atomic():
            removed = mfa.reset(user)
            audit.record(audit.STAFF_RESET_MFA, target=user, reason=reason, changes={'had_mfa': removed})
        self.stdout.write(self.style.SUCCESS(
            f"MFA de {user.email} quitado: en su próximo ingreso a la consola se enrolará de nuevo."
            if removed else f"{user.email} no tenía MFA: se enrolará en su próximo ingreso."
        ))
