# Hallazgo B07 (auditoría QA 2026-11-05): deja los RUT existentes en formato canónico
# ("12.345.678-5") antes de agregar la restricción de unicidad en 0003.

from collections import defaultdict

from django.db import migrations

from core.utils import format_rut

KNOWN_TYPES = {'landlord', 'tenant', 'broker', 'doorman', 'admin'}


def normalize_ruts(apps, schema_editor):
    Person = apps.get_model('people', 'Person')

    groups = defaultdict(list)
    for person in Person.objects.all().only('id', 'rut', 'type'):
        groups[(format_rut(person.rut), person.type)].append(person.id)
    duplicates = {key: ids for key, ids in groups.items() if len(ids) > 1}
    if duplicates:
        detail = "; ".join(f"RUT {rut} ({ptype}): ids {ids}" for (rut, ptype), ids in duplicates.items())
        raise RuntimeError(
            "Hay personas duplicadas con el mismo RUT y tipo. Fusiona o elimina los duplicados "
            f"antes de migrar: {detail}"
        )

    unknown = Person.objects.exclude(type__in=KNOWN_TYPES)
    if unknown.exists():
        raise RuntimeError(
            "Hay personas con un tipo desconocido; corrígelo antes de migrar: "
            + ", ".join(f"id {p.id} ({p.type!r})" for p in unknown)
        )

    for person in Person.objects.all().only('id', 'rut'):
        canonical = format_rut(person.rut)
        if canonical != person.rut:
            Person.objects.filter(pk=person.pk).update(rut=canonical)


class Migration(migrations.Migration):

    dependencies = [
        ('people', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(normalize_ruts, migrations.RunPython.noop),
    ]
