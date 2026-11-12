"""
Planes iniciales y una suscripción para cada corredora que ya existe (plan de la consola, 4.6).

Las corredoras existentes quedan al día en el plan más amplio de su tipo (Corredora Pro o
Independiente Plus), para no quitarles Riesgo ni dejarlas sobre un límite. También calcula el tamaño
de los logos que ya están en disco, que cuenta para el almacenamiento.
"""
from django.db import migrations
from django.utils import timezone


def forwards(apps, schema_editor):
    from organizations.initial_plans import EXISTING_ORGANIZATIONS_PLAN, plan_rows

    Plan = apps.get_model('organizations', 'Plan')
    Organization = apps.get_model('organizations', 'Organization')
    Subscription = apps.get_model('organizations', 'Subscription')
    for row in plan_rows():
        Plan.objects.get_or_create(code=row['code'], defaults=row)
    now = timezone.now()
    for org in Organization.objects.filter(subscription__isnull=True):
        plan = Plan.objects.get(code=EXISTING_ORGANIZATIONS_PLAN[org.kind])
        Subscription.objects.create(organization=org, plan=plan, status='active', status_changed_at=now,
                                    status_reason='Corredora existente al crear los planes.')
        if org.logo:
            try:
                size = org.logo.size or 0
            except (OSError, ValueError):
                size = 0
            Organization.objects.filter(pk=org.pk).update(logo_size=size)


def backwards(apps, schema_editor):
    apps.get_model('organizations', 'Subscription').objects.all().delete()
    apps.get_model('organizations', 'Plan').objects.all().delete()


class Migration(migrations.Migration):

    dependencies = [
        ('organizations', '0004_planes_y_suscripciones'),
    ]

    operations = [
        migrations.RunPython(forwards, backwards),
    ]
