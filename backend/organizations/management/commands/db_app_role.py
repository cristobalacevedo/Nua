"""
Habilita el ingreso del rol `nua_app` con la clave de DB_APP_PASSWORD (plan, sección 4.4, capa 3).

La migración organizations/0006 crea el rol sin ingreso, con sus permisos y la RLS. El entrypoint corre
este comando con el dueño de las tablas (DB_USER) después de migrar y luego levanta la app con
DB_USER=nua_app, así la app queda sujeta a la RLS y los `manage.py` siguen corriendo como dueño.
"""
import os

from django.core.management.base import BaseCommand, CommandError
from django.db import connection

from organizations.rls import APP_ROLE


class Command(BaseCommand):
    help = "Habilita el ingreso del rol nua_app (sujeto a la RLS) con la clave de DB_APP_PASSWORD."

    def handle(self, *args, **options):
        if connection.vendor != 'postgresql':
            raise CommandError("La RLS solo existe en PostgreSQL.")
        password = os.environ.get('DB_APP_PASSWORD', '')
        if len(password) < 12:
            raise CommandError("DB_APP_PASSWORD debe tener al menos 12 caracteres.")
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", [APP_ROLE])
            if cursor.fetchone() is None:
                raise CommandError(f"No existe el rol {APP_ROLE}: corre las migraciones primero.")
            # psycopg2 interpola la clave del lado del cliente, escapada como literal.
            cursor.execute(f"ALTER ROLE {APP_ROLE} WITH LOGIN NOBYPASSRLS PASSWORD %s", [password])
            cursor.execute("SELECT current_database()")
            database = cursor.fetchone()[0]
            cursor.execute(f'GRANT CONNECT ON DATABASE "{database}" TO {APP_ROLE}')
        self.stdout.write(f"El rol {APP_ROLE} puede ingresar a {database} (sujeto a la RLS).")
