"""Contacto y cuenta bancaria de las personas, cifrados en reposo (RNF01), y el índice ciego del correo."""
import core.fields
from django.db import migrations, models

from core.migration_utils import encrypt_columns
from core.encryption import blind_index, decrypt as open_value

encrypt, decrypt = encrypt_columns('people', {'Person': ('email', 'phone', 'account_num')})


def fill_index(apps, schema_editor):
    """El índice ciego del correo, con lo que se busca a una persona por su correo completo."""
    quote = schema_editor.connection.ops.quote_name
    for name in ('Person', 'HistoricalPerson'):
        meta = apps.get_model('people', name)._meta
        table, pk = quote(meta.db_table), quote(meta.pk.column)
        with schema_editor.connection.cursor() as cursor:
            cursor.execute(f"SELECT {pk}, email FROM {table} WHERE email <> ''")
            for row_pk, email in cursor.fetchall():
                cursor.execute(f"UPDATE {table} SET email_index = %s WHERE {pk} = %s",
                               [blind_index(open_value(email)), row_pk])
    schema_editor.execute("SET CONSTRAINTS ALL IMMEDIATE")


class Migration(migrations.Migration):

    dependencies = [
        ('people', '0006_identificador_publico'),
    ]

    operations = [
        migrations.AddField(
            model_name='historicalperson',
            name='email_index',
            field=models.CharField(blank=True, db_index=True, editable=False, max_length=64),
        ),
        migrations.AddField(
            model_name='person',
            name='email_index',
            field=models.CharField(blank=True, db_index=True, editable=False, max_length=64),
        ),
        migrations.AlterField(
            model_name='historicalperson',
            name='account_num',
            field=core.fields.EncryptedCharField(max_length=100),
        ),
        migrations.AlterField(
            model_name='historicalperson',
            name='email',
            field=core.fields.EncryptedEmailField(max_length=254),
        ),
        migrations.AlterField(
            model_name='historicalperson',
            name='phone',
            field=core.fields.EncryptedCharField(max_length=50),
        ),
        migrations.AlterField(
            model_name='person',
            name='account_num',
            field=core.fields.EncryptedCharField(max_length=100),
        ),
        migrations.AlterField(
            model_name='person',
            name='email',
            field=core.fields.EncryptedEmailField(max_length=254),
        ),
        migrations.AlterField(
            model_name='person',
            name='phone',
            field=core.fields.EncryptedCharField(max_length=50),
        ),
        migrations.RunPython(encrypt, decrypt),
        migrations.RunPython(fill_index, migrations.RunPython.noop),
    ]
