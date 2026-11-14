from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('organizations', '0006_seguridad_por_fila'),
    ]

    operations = [
        migrations.AddField(
            model_name='organization',
            name='purged_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
        migrations.AddField(
            model_name='historicalorganization',
            name='purged_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
    ]
