from django.apps import apps
from django.core.management.base import BaseCommand
from django.db import connection, transaction

from core.encryption import blind_index, reencrypt_table
from core.fields import encrypted_columns


class Command(BaseCommand):
    help = ("Vuelve a cifrar los datos sensibles (RNF01) con la primera clave de FIELD_ENCRYPTION_KEYS: los campos "
            "cifrados de todos los modelos y su historial, los índices ciegos y las cartolas. Se corre al definir o "
            "cambiar la clave; cuando termina, la clave anterior ya no hace falta.")

    def handle(self, *args, **options):
        from people.models import Person
        from reconciliation.models import BankStatement

        rows = 0
        with transaction.atomic():
            for model in apps.get_models():
                columns = encrypted_columns(model)
                if columns:
                    rows += reencrypt_table(connection, model._meta.db_table, model._meta.pk.column, columns)
            for model in (Person, Person.history.model):
                for person in model.objects.exclude(email='').only('email').iterator():
                    model.objects.filter(pk=person.pk).update(email_index=blind_index(person.email))
        files = 0
        for statement in BankStatement.objects.exclude(file='').only('file').iterator():
            if statement.file.storage.exists(statement.file.name):
                statement.file.storage.rewrite(statement.file.name)
                files += 1
        self.stdout.write(self.style.SUCCESS(f'{rows} filas y {files} cartolas cifradas con la clave vigente.'))
