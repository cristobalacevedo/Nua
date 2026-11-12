"""
Paso 2 de 3 de la migración a multi-tenant (plan, sección 4.3): todo lo que ya existe pasa a una
"Corredora inicial", persona jurídica con datos por completar (se corrigen en el admin de Django).

- Si la base no tiene usuarios ni cartera (una base nueva o la de los tests), no crea nada.
- Los usuarios quedan en esa corredora. Su titular es el MASTER más antiguo; si no hay, el superusuario
  más antiguo; si tampoco, el usuario más antiguo. Los demás MASTER pasan a ADMIN (un titular por corredora).
- Los tipos de propiedad existentes quedan como globales de Nua (sin corredora).
- El paso 1 agregó las columnas nulas y el paso 3 (people 0005, properties 0006) las deja NOT NULL.
"""
from django.db import migrations

CARTERA = [
    ('people', 'Person'),
    ('properties', 'Property'),
    ('properties', 'Rental'),
    ('properties', 'Payment'),
    ('properties', 'Expense'),
    ('properties', 'PropertyImage'),
    ('properties', 'RiskAssessment'),
]
# RUT de relleno con dígito verificador válido: 76.000.000-0. Se reemplaza por el real en el admin.
RUT_POR_COMPLETAR = '76.000.000-0'
POR_COMPLETAR = 'Por completar'


def crear_corredora_inicial(apps, schema_editor):
    Organization = apps.get_model('organizations', 'Organization')
    User = apps.get_model('accounts', 'User')
    Town = apps.get_model('core', 'Town')
    modelos = [apps.get_model(app, model) for app, model in CARTERA]

    if not User.objects.exists() and not any(m.objects.exists() for m in modelos):
        return
    town = Town.objects.order_by('id').first()
    if town is None:
        raise RuntimeError(
            "Hay datos que asignar a la Corredora inicial, pero no hay comunas para su domicilio. "
            "Carga los catálogos (python seed_core_data.py) y vuelve a migrar."
        )

    usuarios = User.objects.filter(platform_role__isnull=True).order_by('date_joined', 'id')
    titular = (usuarios.filter(role='MASTER').first() or usuarios.filter(is_superuser=True).first()
               or usuarios.first())
    nombre_titular = (f"{titular.first_name} {titular.last_name}".strip() or titular.username) if titular else POR_COMPLETAR

    corredora = Organization.objects.create(
        kind='legal',
        rut=RUT_POR_COMPLETAR,
        display_name='Corredora inicial',
        legal_name='Corredora inicial (completar datos)',
        business_activity='Corretaje de propiedades',
        legal_representative_name=nombre_titular,
        legal_representative_rut=RUT_POR_COMPLETAR,
        street=POR_COMPLETAR,
        street_number='S/N',
        town=town,
        email=titular.email if titular else '',
    )
    usuarios.update(organization=corredora)
    if titular is not None:
        usuarios.filter(role='MASTER').exclude(pk=titular.pk).update(role='ADMIN')
        usuarios.filter(pk=titular.pk).update(role='MASTER')
    for modelo in modelos:
        modelo.objects.update(organization=corredora)


def deshacer(apps, schema_editor):
    Organization = apps.get_model('organizations', 'Organization')
    User = apps.get_model('accounts', 'User')
    for app, model in CARTERA:
        apps.get_model(app, model).objects.update(organization=None)
    User.objects.update(organization=None)
    Organization.objects.filter(rut=RUT_POR_COMPLETAR).delete()


class Migration(migrations.Migration):

    dependencies = [
        ('organizations', '0001_initial'),
        ('accounts', '0003_organizacion_rol_plataforma_rut'),
        ('people', '0004_organizacion'),
        ('properties', '0005_organizacion'),
    ]

    operations = [
        migrations.RunPython(crear_corredora_inicial, deshacer),
    ]
