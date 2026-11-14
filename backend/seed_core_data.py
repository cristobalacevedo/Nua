import os
import re
import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "nua_backend.settings")
django.setup()

from core.models import Country, Region, Town, Bank, BankAccountType
from properties.models import PropertyType
from accounts.models import User
from django.db import connection

def seed_all():
    print("Iniciando siembra de datos maestros para PostgreSQL...")

    # 1. Superuser
    admin_user, created = User.objects.get_or_create(
        username='admin',
        defaults={
            'email': 'admin@nua.cl',
            'is_staff': True,
            'is_superuser': True,
            # Rol coherente con el superusuario: role_rank ya lo trata como MASTER.
            'role': 'MASTER',
        }
    )
    if created:
        admin_user.set_password('admin123')
        admin_user.save()
        print("Superusuario 'admin' creado exitosamente (clave: admin123).")
    else:
        print("Superusuario 'admin' ya existe.")

    # 2. Country
    country, _ = Country.objects.get_or_create(id=1, defaults={'name': 'Chile'})
    print(f"País listo: {country.name}")

    # 3. Regions
    regions_data = [
        (1, 'Región de Arica y Parinacota'),
        (2, 'Región de Tarapacá'),
        (3, 'Región de Antofagasta'),
        (4, 'Región de Atacama'),
        (5, 'Región de Coquimbo'),
        (6, 'Región de Valparaíso'),
        (7, 'Región Metropolitana de Santiago'),
        (8, "Región del Libertador General Bernardo O'Higgins"),
        (9, 'Región del Maule'),
        (10, 'Región de Ñuble'),
        (11, 'Región del Biobío'),
        (12, 'Región de La Araucanía'),
        (13, 'Región de Los Ríos'),
        (14, 'Región de Los Lagos'),
        (15, 'Región Aysén del General Carlos Ibáñez del Campo'),
        (16, 'Región de Magallanes y de la Antártica Chilena'),
    ]
    for r_id, r_name in regions_data:
        Region.objects.update_or_create(id=r_id, defaults={'name': r_name, 'country': country})
    print(f"{len(regions_data)} regiones cargadas correctamente.")

    # 4. Property Types
    types = [
        (1, "Casa"),
        (2, "Departamento"),
        (3, "Bodega"),
        (4, "Estacionamiento"),
        (5, "Oficina"),
        (6, "Industrial"),
        (7, "Comercial"),
        (8, "Parcela/Terreno")
    ]
    for pt_id, pt_name in types:
        PropertyType.objects.update_or_create(id=pt_id, defaults={'name': pt_name})
    print(f"{len(types)} tipos de propiedad cargados.")

    # 5. Bank Account Types
    acc_types = ['CUENTA CORRIENTE', 'CUENTA VISTA', 'CUENTA DE AHORRO']
    for at_name in acc_types:
        BankAccountType.objects.get_or_create(name=at_name)
    print(f"{len(acc_types)} tipos de cuenta bancaria listos.")

    # 6. Banks
    banks = [
        'BANCO DE CHILE - EDWARDS',
        'BANCO INTERNACIONAL',
        'BANCO DEL ESTADO DE CHILE',
        'SCOTIABANK',
        'BCI / MACH',
        'BANCO DO BRASIL S.A.',
        'ITAU CORPBANCA',
        'BANCO BICE',
        'HSBC BANK',
        'BANCO SANTANDER',
        'ITAU CHILE',
        'BANCO SECURITY',
        'BANCO FALABELLA',
        'BANCO RIPLEY',
        'BANCO CONSORCIO',
        'BANCO PARIS',
        'BBVA (BCO BILBAO VIZCAYA ARG)',
        'COOPEUCH DALE',
        'LA POLAR PREPAGO',
        'PREPAGO LOS HEROES',
        'TENPO PREPAGO S.A.',
        'TAPP CAJA LOS ANDES',
        'GLOBAL66',
        'COPEC PAY',
        'PREX',
        'FINTUAL',
        'MERCADO PAGO'
    ]
    for b_name in banks:
        Bank.objects.get_or_create(name=b_name)
    print(f"{len(banks)} bancos cargados.")

    # 7. Towns (from queries/Town.sql if available)
    towns_sql_path = os.path.join(os.path.dirname(__file__), 'queries', 'Town.sql')
    if os.path.exists(towns_sql_path):
        with open(towns_sql_path, 'r', encoding='utf-8') as f:
            content = f.read()

        # Extract ("Name", id) or ('Name', id)
        pattern = re.compile(r'\(["\']([^"\']+)["\']\s*,\s*["\']?(\d+)["\']?\)')
        matches = pattern.findall(content)
        count = 0
        for town_name, reg_id in matches:
            try:
                reg = Region.objects.get(id=int(reg_id))
                Town.objects.get_or_create(name=town_name.strip(), region=reg)
                count += 1
            except Exception as e:
                pass
        print(f"{count} comunas cargadas desde Town.sql.")

    # 8. Reset PostgreSQL sequences so subsequent inserts auto-increment without conflict
    if connection.vendor == 'postgresql':
        with connection.cursor() as cursor:
            tables = ['core_country', 'core_region', 'core_town', 'properties_propertytype', 'core_bank', 'core_bankaccounttype', 'accounts_user']
            for table in tables:
                cursor.execute(f"SELECT setval(pg_get_serial_sequence('\"{table}\"', 'id'), coalesce(max(id), 1), max(id) IS NOT null) FROM \"{table}\";")
        print("Secuencias de PostgreSQL sincronizadas correctamente.")

    seed_organizations(admin_user)

    print("\n¡Siembra de datos iniciales completada con éxito!")


def seed_organizations(admin_user):
    """
    Corredoras de ejemplo (plan de la consola, sección 6.3): "Corredora demo" (jurídica) con el admin
    como titular, "Corredora B" (jurídica) para probar el aislamiento y un corredor independiente
    (persona natural). Si el admin ya tiene corredora (p. ej. la "Corredora inicial" que creó la
    migración en una base existente), se respeta.
    """
    from organizations.models import Organization, OrganizationKind

    town = Town.objects.filter(name='Providencia').first() or Town.objects.order_by('id').first()
    if town is None:
        print("Sin comunas: no se crearon las corredoras de ejemplo.")
        return

    def corredora(rut, **fields):
        org, _ = Organization.objects.get_or_create(rut=rut, defaults={'town': town, **fields})
        return org

    demo = corredora(
        '77.345.678-K', kind=OrganizationKind.LEGAL, display_name='Corredora demo', legal_name='Corredora Demo SpA',
        business_activity='Corretaje y administración de propiedades', legal_representative_name='Administrador Demo',
        legal_representative_rut='12.345.678-5', street='Av. Providencia', street_number='1208', unit='oficina 503',
        email='contacto@demo.ejemplo.cl',
    )
    other = corredora(
        '76.543.210-3', kind=OrganizationKind.LEGAL, display_name='Corredora B', legal_name='Corredora B Ltda.',
        business_activity='Corretaje de propiedades', legal_representative_name='Beatriz Bravo',
        legal_representative_rut='11.111.111-1', street='Huérfanos', street_number='1160', email='contacto@b.ejemplo.cl',
    )
    independiente = corredora(
        '13.456.789-9', kind=OrganizationKind.NATURAL, display_name='Marcela Tapia Propiedades',
        first_names='Marcela', last_names='Tapia Godoy', street='Av. Irarrázaval', street_number='3150',
        unit='depto 702', email='marcela.tapia@ejemplo.cl',
    )

    if admin_user.organization_id is None:
        admin_user.organization = demo
        admin_user.role = 'MASTER'
        admin_user.save(update_fields=['organization', 'role'])

    # Titulares de las otras dos (misma clave de desarrollo que el admin).
    # Se ingresa con el correo. En persona natural, el RUT del único usuario es el de la corredora.
    for username, org, email, rut in (('corredora_b', other, 'beatriz.bravo@ejemplo.cl', '11.111.111-1'),
                                      ('independiente', independiente, 'marcela.tapia@ejemplo.cl', independiente.rut)):
        user, created = User.objects.get_or_create(
            username=username, defaults={'organization': org, 'role': 'MASTER', 'email': email, 'rut': rut})
        if created:
            user.set_password('admin123')
            user.save()

    # Planes y suscripciones (plan, sección 4.6). Una corredora que ya tiene suscripción se respeta.
    from organizations.initial_plans import plan_rows
    from organizations.models import Plan, SubscriptionStatus
    from organizations.subscriptions import start_subscription

    for row in plan_rows():
        Plan.objects.get_or_create(code=row['code'], defaults=row)
    for org, code in ((demo, 'corredora-pro'), (other, 'corredora'), (independiente, 'independiente')):
        if org.subscription_or_none is None:
            start_subscription(org, Plan.objects.get(code=code), status=SubscriptionStatus.ACTIVE)
    print("Corredoras de ejemplo listas: Corredora demo (admin), Corredora B y Marcela Tapia Propiedades "
          "(plan Independiente: sin Riesgo y hasta 25 propiedades).")

    # Owner del staff de Nua para la consola (plan, sección 6.3), con la misma clave de desarrollo. Se
    # enrola en el MFA en su primer ingreso a la consola. Nunca usar estas credenciales fuera de desarrollo.
    staff, created = User.objects.get_or_create(
        username='owner@nua.cl', defaults={'email': 'owner@nua.cl', 'first_name': 'Owner', 'platform_role': 'OWNER'})
    if created:
        staff.set_password('admin123')
        staff.save()
        print("Staff de desarrollo: owner@nua.cl (Owner de la consola).")
    seed_console_e2e_staff()


# Secretos TOTP fijos de las cuentas de los e2e de la consola (frontend/e2e/consola.spec.ts los repite
# para calcular el código). Solo en desarrollo: con DEBUG=False no se crean.
E2E_STAFF = (
    ('consola-e2e@nua.cl', 'OWNER', 'Owner e2e', 'NUAE2EOWNERDEVKEY234567ABCDEFGHI'),
    ('lectura-e2e@nua.cl', 'VIEWER', 'Lectura e2e', 'NUAE2ELECTURADEVKEY234567ABCDEFG'),
)


def seed_console_e2e_staff():
    from django.conf import settings
    from django.utils import timezone
    from backoffice import mfa
    from backoffice.models import StaffMFA

    if not settings.DEBUG:
        return
    for email, role, name, secret in E2E_STAFF:
        user, created = User.objects.get_or_create(
            username=email, defaults={'email': email, 'first_name': name, 'platform_role': role})
        if created:
            user.set_password('admin123')
            user.save()
        StaffMFA.objects.get_or_create(user=user, defaults={'secret_encrypted': mfa.encrypt(secret),
                                                            'confirmed_at': timezone.now()})
    print("Staff de los e2e de la consola: consola-e2e@nua.cl (Owner) y lectura-e2e@nua.cl (Lectura), "
          "con el MFA ya enrolado (solo en desarrollo).")

if __name__ == '__main__':
    seed_all()
