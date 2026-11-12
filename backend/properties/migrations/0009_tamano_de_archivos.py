"""
Tamaño de las fotos y boletas que ya existen, para el límite de almacenamiento del plan (plan de la
consola, 4.6). Un archivo que ya no está en disco cuenta como 0.
"""
from django.db import migrations


def _size(field_file):
    if not field_file:
        return 0
    try:
        return field_file.size or 0
    except (OSError, ValueError):
        return 0


def forwards(apps, schema_editor):
    for model_name, field in (('PropertyImage', 'image'), ('Expense', 'invoice_image')):
        Model = apps.get_model('properties', model_name)
        for obj in Model.objects.exclude(**{field: ''}).exclude(**{f'{field}__isnull': True}).iterator():
            size = _size(getattr(obj, field))
            if size:
                Model.objects.filter(pk=obj.pk).update(file_size=size)


class Migration(migrations.Migration):

    dependencies = [
        ('properties', '0008_archivar_y_tamano'),
    ]

    operations = [
        migrations.RunPython(forwards, migrations.RunPython.noop),
    ]
