import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    """Hallazgo A2 (auditoría QA 2026-11-05): borrar un país o una región ya no elimina en cascada."""

    dependencies = [
        ('core', '0001_initial'),
    ]

    operations = [
        migrations.AlterField(
            model_name='region',
            name='country',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name='regions', to='core.country'),
        ),
        migrations.AlterField(
            model_name='town',
            name='region',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name='towns', to='core.region'),
        ),
    ]
