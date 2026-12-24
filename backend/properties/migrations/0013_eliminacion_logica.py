"""Eliminación lógica de la cartera y versión inicial de las cuotas que no la tenían (RF11)."""
from django.conf import settings
from django.db import migrations, models

from core.migration_utils import backfill_initial_history


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0004_valor_uf'),
        ('organizations', '0009_datos_cifrados'),
        ('people', '0008_eliminacion_logica'),
        ('properties', '0012_datos_cifrados'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name='property',
            name='unique_property_rol_sii_per_organization',
        ),
        migrations.AddField(
            model_name='expense',
            name='deleted_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
        migrations.AddField(
            model_name='historicalexpense',
            name='deleted_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
        migrations.AddField(
            model_name='historicalpayment',
            name='deleted_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
        migrations.AddField(
            model_name='historicalproperty',
            name='deleted_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
        migrations.AddField(
            model_name='historicalpropertytype',
            name='deleted_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
        migrations.AddField(
            model_name='historicalrental',
            name='deleted_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
        migrations.AddField(
            model_name='payment',
            name='deleted_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
        migrations.AddField(
            model_name='property',
            name='deleted_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
        migrations.AddField(
            model_name='propertytype',
            name='deleted_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
        migrations.AddField(
            model_name='rental',
            name='deleted_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
        migrations.AddConstraint(
            model_name='property',
            constraint=models.UniqueConstraint(condition=models.Q(('rol_sii__isnull', False), models.Q(('rol_sii', ''), _negated=True), ('deleted_at__isnull', True)), fields=('organization', 'rol_sii'), name='unique_property_rol_sii_per_organization'),
        ),
        backfill_initial_history('properties', 'Payment'),
    ]
