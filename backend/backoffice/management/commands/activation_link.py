"""
Emite un enlace de activación o restablecimiento para una cuenta de una corredora (plan, sección 4.8),
mientras la consola no exista (fase 5). Exige el motivo y el medio de verificación de identidad, que
quedan en la auditoría junto con quién recibe el enlace. El enlace se envía SOLO al correo registrado de
la cuenta, nunca a uno que se pida en la misma conversación.

    manage.py activation_link --email titular@corredora.cl --reason "Olvidó su clave" \\
        --verification "Pidió desde su correo registrado; confirmó RUT y domicilio de la corredora"
"""
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from accounts.activation import activation_link, expires_at
from backoffice import audit


class Command(BaseCommand):
    help = "Emite un enlace de activación o restablecimiento (vence en 72 horas y sirve una vez)."

    def add_arguments(self, parser):
        parser.add_argument('--email', required=True)
        parser.add_argument('--reason', required=True)
        parser.add_argument('--verification', required=True, help="Cómo se verificó la identidad de la persona.")

    def handle(self, *args, email, reason, verification, **options):
        user = get_user_model().objects.filter(email__iexact=email.strip(), platform_role__isnull=True,
                                               is_active=True).first()
        if user is None or user.organization_id is None:
            raise CommandError(f"No hay una cuenta activa de una corredora con el correo {email}.")
        try:
            audit.record(audit.USER_RESET_LINK, organization=user.organization, target=user, reason=reason,
                         verification=verification, changes={'sent_to': user.email})
        except audit.MissingJustification as exc:
            raise CommandError(str(exc))
        link = activation_link(user)
        token = link.rsplit('.', 1)[-1]
        self.stdout.write(f"Enlace para {user.email} (envíalo solo a ese correo):\n{link}")
        self.stdout.write(f"Vence: {expires_at(token):%Y-%m-%d %H:%M} UTC. Sirve una sola vez.")
