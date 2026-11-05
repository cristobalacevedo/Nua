# Zona horaria configurable por usuario (auditoría QA 2026-11-05, KPIs del Dashboard).
# Los usuarios existentes quedan con America/Santiago.

import accounts.timezones
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0001_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='historicaluser',
            name='timezone',
            field=models.CharField(default='America/Santiago', max_length=64, validators=[accounts.timezones.validate_timezone_name]),
        ),
        migrations.AddField(
            model_name='user',
            name='timezone',
            field=models.CharField(default='America/Santiago', max_length=64, validators=[accounts.timezones.validate_timezone_name]),
        ),
    ]
