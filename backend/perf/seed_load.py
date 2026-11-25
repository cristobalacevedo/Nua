"""
Cartera de prueba para la prueba de carga (`perf/load_test.py`): 30 propietarios, 60 arrendatarios,
60 propiedades, 45 contratos de 12 meses con sus cuotas (las vencidas, casi todas pagadas) y 60 gastos,
en la corredora del titular `admin` de `seed_core_data.py`. Pasa por la API (APIClient), así los
contratos generan sus cuotas igual que en la aplicación. Solo para un entorno de prueba:

    docker compose -p <proyecto> -f docker-compose.prod.yml exec backend python perf/seed_load.py

Se puede correr una vez por base de datos (los RUT se repetirían).
"""
import os
import random
import sys
from datetime import timedelta

import django

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'nua_backend.settings')
django.setup()

from django.utils import timezone  # noqa: E402
from rest_framework.test import APIClient  # noqa: E402

from accounts.models import User  # noqa: E402
from core.models import Bank, BankAccountType, Town  # noqa: E402
from core.utils import format_rut  # noqa: E402
from properties.models import PropertyType  # noqa: E402

random.seed(42)


def rut(body):
    total, factor = 0, 2
    for digit in reversed(str(body)):
        total += int(digit) * factor
        factor = 2 if factor == 7 else factor + 1
    dv = 11 - total % 11
    return format_rut(f"{body}-{'0' if dv == 11 else 'K' if dv == 10 else dv}")


def main():
    admin = User.objects.get(username='admin')
    client = APIClient()
    client.force_authenticate(admin)
    client.defaults['SERVER_NAME'] = 'localhost'

    def post(path, data):
        response = client.post(path, data, format='json')
        if response.status_code >= 400:
            raise SystemExit(f"{path}: {response.status_code} {response.data}")
        return response.data

    bank, account_type = Bank.objects.first(), BankAccountType.objects.first()
    towns = list(Town.objects.order_by('id')[:20])
    property_type = PropertyType.objects.filter(organization__isnull=True).first()

    def person(path, body, name):
        return post(path, {'rut': rut(body), 'name': name, 'surname': 'Carga', 'email': f'carga{body}@ejemplo.cl',
                           'phone': '+56911111111', 'bank': bank.id, 'bank_account_type': account_type.id,
                           'account_num': str(body)})['id']

    landlords = [person('/api/landlords/', 15000000 + i, f'Propietario{i}') for i in range(30)]
    tenants = [person('/api/tenants/', 16000000 + i, f'Arrendatario{i}') for i in range(60)]
    properties = [post('/api/properties/', {
        'street_name': f'Calle Carga {i}', 'num1': str(100 + i), 'town': towns[i % len(towns)].id,
        'landlord': landlords[i % len(landlords)], 'property_type': str(property_type.public_id),
        'size': random.randint(35, 140), 'price_clp': random.randint(60, 250) * 1_000_000,
    })['id'] for i in range(60)]

    today = timezone.localdate()
    rentals = 0
    for i in range(45):
        start = (today - timedelta(days=30 * random.randint(1, 10))).replace(day=1)
        rental = post('/api/rentals/', {
            'property': properties[i], 'tenant': tenants[i], 'price_clp': random.randint(35, 120) * 10_000,
            'duration_months': 12, 'start_date': start.isoformat(),
        })
        rentals += 1
        # Las cuotas vencidas quedan pagadas, salvo una de cada diez (atrasos para el Resumen).
        for installment in rental['schedule']:
            if installment['due_date'] < today.isoformat() and random.random() > 0.1:
                response = client.patch(f"/api/payments/{installment['id']}/",
                                        {'payment_date': installment['due_date'], 'payment_method': 'Transferencia'},
                                        format='json')
                if response.status_code >= 400:
                    raise SystemExit(f"pago: {response.status_code} {response.data}")

    for i in range(60):
        post('/api/expenses/', {'property': properties[i % 60], 'description': f'Gasto de carga {i}',
                                'category': 'Mantenimiento', 'amount': random.randint(10, 300) * 1000,
                                'date': (today - timedelta(days=random.randint(0, 300))).isoformat()})

    print(f"Listo: {len(landlords)} propietarios, {len(tenants)} arrendatarios, {len(properties)} propiedades, "
          f"{rentals} contratos y 60 gastos.")


if __name__ == '__main__':
    main()
