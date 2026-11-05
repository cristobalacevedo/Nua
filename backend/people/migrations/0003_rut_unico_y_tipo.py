# Hallazgos B06 y B07 (auditoría QA 2026-11-05): tipo de persona restringido a valores
# conocidos y RUT único por tipo (los RUT ya quedaron en formato canónico en 0002).

from django.db import migrations, models

PERSON_TYPES = [('landlord', 'Propietario'), ('tenant', 'Arrendatario'), ('broker', 'Corredor'),
                ('doorman', 'Conserje'), ('admin', 'Administrador')]


class Migration(migrations.Migration):

    dependencies = [
        ('people', '0002_normalizar_rut'),
    ]

    operations = [
        migrations.AlterField(
            model_name='historicalperson',
            name='type',
            field=models.CharField(choices=PERSON_TYPES, max_length=50),
        ),
        migrations.AlterField(
            model_name='person',
            name='type',
            field=models.CharField(choices=PERSON_TYPES, max_length=50),
        ),
        migrations.AddConstraint(
            model_name='person',
            constraint=models.UniqueConstraint(fields=('rut', 'type'), name='unique_person_rut_per_type'),
        ),
    ]
