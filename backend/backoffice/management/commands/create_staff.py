"""
Crea una cuenta del staff de Nua (plan, sección 4.7). El primer Owner se crea así; los siguientes, desde
la consola (fase 5). La cuenta se enrola en el MFA en su primer ingreso a la consola.

    manage.py create_staff --email owner@nua.cl --role OWNER --first-name Ana --last-name Rojas

Sin --password, la pide dos veces sin mostrarla (no queda en el historial de la terminal).
"""
import getpass

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.models import PlatformRole
from backoffice import audit


class Command(BaseCommand):
    help = "Crea una cuenta del staff de Nua para la consola (Owner, Operador o Lectura)."

    def add_arguments(self, parser):
        parser.add_argument('--email', required=True)
        parser.add_argument('--role', required=True, choices=PlatformRole.values)
        parser.add_argument('--first-name', dest='first_name', default='')
        parser.add_argument('--last-name', dest='last_name', default='')
        parser.add_argument('--password', help="Solo para scripts; si no, se pide sin mostrarla.")

    def handle(self, *args, email, role, first_name, last_name, password, **options):
        User = get_user_model()
        email = email.strip()
        if User.objects.filter(email__iexact=email).exists():
            raise CommandError(f"Ya existe una cuenta con el correo {email}.")
        if password is None:
            password = getpass.getpass("Contraseña: ")
            if password != getpass.getpass("Repite la contraseña: "):
                raise CommandError("Las contraseñas no coinciden.")
        candidate = User(email=email, first_name=first_name, last_name=last_name)
        try:
            validate_password(password, user=candidate)
        except ValidationError as exc:
            raise CommandError(" ".join(exc.messages))
        with transaction.atomic():
            user = User.objects.create_user(username=email.lower()[:150], email=email, password=password,
                                            first_name=first_name, last_name=last_name, platform_role=role)
            audit.record(audit.STAFF_CREATE, target=user, changes={'email': email, 'platform_role': role},
                         reason="manage.py create_staff")
        self.stdout.write(self.style.SUCCESS(
            f"Cuenta de staff creada: {email} ({PlatformRole(role).label}). Al ingresar a la consola se enrolará en el MFA."
        ))
