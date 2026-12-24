"""Datos bancarios de los abonos, cifrados en reposo (RNF01). Las cartolas guardadas antes se cifran con
`manage.py encrypt_fields`."""
import core.fields
import core.storage
import reconciliation.models
from django.db import migrations, models

from core.migration_utils import encrypt_columns

encrypt, decrypt = encrypt_columns('reconciliation', {'BankMovement': ('description', 'rut', 'reference')})


class Migration(migrations.Migration):

    dependencies = [
        ('reconciliation', '0002_seguridad_por_fila'),
    ]

    operations = [
        migrations.AlterField(
            model_name='bankmovement',
            name='description',
            field=core.fields.EncryptedCharField(blank=True, max_length=500),
        ),
        migrations.AlterField(
            model_name='bankmovement',
            name='reference',
            field=core.fields.EncryptedCharField(blank=True, max_length=100),
        ),
        migrations.AlterField(
            model_name='bankmovement',
            name='rut',
            field=core.fields.EncryptedCharField(blank=True, max_length=12),
        ),
        migrations.AlterField(
            model_name='bankstatement',
            name='file',
            field=models.FileField(storage=core.storage.encrypted_storage, upload_to=reconciliation.models.statement_path),
        ),
        migrations.AlterField(
            model_name='historicalbankmovement',
            name='description',
            field=core.fields.EncryptedCharField(blank=True, max_length=500),
        ),
        migrations.AlterField(
            model_name='historicalbankmovement',
            name='reference',
            field=core.fields.EncryptedCharField(blank=True, max_length=100),
        ),
        migrations.AlterField(
            model_name='historicalbankmovement',
            name='rut',
            field=core.fields.EncryptedCharField(blank=True, max_length=12),
        ),
        migrations.RunPython(encrypt, decrypt),
    ]
