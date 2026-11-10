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

    print("\n¡Siembra de datos iniciales completada con éxito!")

if __name__ == '__main__':
    seed_all()
