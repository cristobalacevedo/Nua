"""Contacto y cuenta bancaria de la corredora, cifrados en reposo (RNF01)."""
import core.fields
from django.db import migrations

from core.migration_utils import encrypt_columns

encrypt, decrypt = encrypt_columns('organizations', {'Organization': ('phone', 'email', 'billing_email', 'bank_account_number')})


class Migration(migrations.Migration):

    dependencies = [
        ('organizations', '0008_identificador_publico'),
    ]

    operations = [
        migrations.AlterField(
            model_name='historicalorganization',
            name='bank_account_number',
            field=core.fields.EncryptedCharField(blank=True, max_length=100),
        ),
        migrations.AlterField(
            model_name='historicalorganization',
            name='billing_email',
            field=core.fields.EncryptedEmailField(blank=True, max_length=254),
        ),
        migrations.AlterField(
            model_name='historicalorganization',
            name='email',
            field=core.fields.EncryptedEmailField(blank=True, max_length=254),
        ),
        migrations.AlterField(
            model_name='historicalorganization',
            name='phone',
            field=core.fields.EncryptedCharField(blank=True, max_length=50),
        ),
        migrations.AlterField(
            model_name='organization',
            name='bank_account_number',
            field=core.fields.EncryptedCharField(blank=True, max_length=100),
        ),
        migrations.AlterField(
            model_name='organization',
            name='billing_email',
            field=core.fields.EncryptedEmailField(blank=True, max_length=254),
        ),
        migrations.AlterField(
            model_name='organization',
            name='email',
            field=core.fields.EncryptedEmailField(blank=True, max_length=254),
        ),
        migrations.AlterField(
            model_name='organization',
            name='phone',
            field=core.fields.EncryptedCharField(blank=True, max_length=50),
        ),
        migrations.RunPython(encrypt, decrypt),
    ]
