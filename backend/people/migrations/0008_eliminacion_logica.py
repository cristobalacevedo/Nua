"""Eliminación lógica de las personas (RF11, core/soft_delete.py)."""
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0004_valor_uf'),
        ('organizations', '0009_datos_cifrados'),
        ('people', '0007_datos_cifrados'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name='person',
            name='unique_person_rut_type_per_organization',
        ),
        migrations.AddField(
            model_name='historicalperson',
            name='deleted_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
        migrations.AddField(
            model_name='person',
            name='deleted_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
        migrations.AddConstraint(
            model_name='person',
            constraint=models.UniqueConstraint(condition=models.Q(('deleted_at__isnull', True)), fields=('organization', 'rut', 'type'), name='unique_person_rut_type_per_organization'),
        ),
    ]
