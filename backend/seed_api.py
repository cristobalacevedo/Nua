import os
import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "nua_backend.settings")
django.setup()

from rest_framework.test import APIClient
from accounts.models import User

# El admin y su corredora los crea seed_core_data.py: la API de la corredora exige pertenecer a una.
admin = User.objects.filter(username='admin').first()
if admin is None or admin.organization_id is None:
    raise SystemExit("Primero corre seed_core_data.py: crea al usuario admin y su corredora.")

client = APIClient()
response = client.post('/api/auth/login/', {'username': 'admin', 'password': 'admin123'})
token = response.data['access']
client.credentials(HTTP_AUTHORIZATION='Bearer ' + token)

# 1. Catálogos de Nua (los carga seed_core_data.py; desde la API de la corredora solo se leen).
town_id = client.get('/api/towns/').data[0]['id']
pt_id = client.get('/api/property-types/').data[0]['id']
bank_id = client.get('/api/banks/').data[0]['id']
acc_id = client.get('/api/bank-account-types/').data[0]['id']

# 2. People
r_landlord = client.post('/api/people/', {
    'rut': '12345678-5', 'type': 'landlord', 'name': 'Don', 'surname': 'Barriga', 'email': 'd@b.com',
    'bank': bank_id, 'bank_account_type': acc_id, 'phone': '+56912345678', 'account_num': '123456'
})
# If already exists, grab ID via GET
if r_landlord.status_code != 201:
    landlord_id = client.get('/api/people/?search=12345678-5').data['results'][0]['id']
else:
    landlord_id = r_landlord.data['id']

r_tenant = client.post('/api/people/', {
    'rut': '11111111-1', 'type': 'tenant', 'name': 'Don', 'surname': 'Ramon', 'email': 'd@r.com',
    'bank': bank_id, 'bank_account_type': acc_id, 'phone': '+56987654321', 'account_num': '654321'
})
if r_tenant.status_code != 201:
    tenant_id = client.get('/api/people/?search=11111111-1').data['results'][0]['id']
else:
    tenant_id = r_tenant.data['id']

# 3. Property
r_prop = client.post('/api/properties/', {
    'street_name': 'La Vecindad', 'num1': '71', 'town': town_id, 'property_type': pt_id, 
    'landlord': landlord_id, 'available': True, 'price_clp': 250000, 'size': 60, 'total_size': 60, 'rooms': 1, 'bathrooms': 1
})
prop_id = r_prop.data['id']

# 4. Rental
r_rental = client.post('/api/rentals/', {
    'property': prop_id, 'tenant': tenant_id, 'start_date': '2026-01-01', 
    'duration_months': 14, 'price_clp': 250000, 'active': True
})

print(f"✅ Propiedad {prop_id} creada y arrendada con éxito!")
print(f"✅ 14 pagos generados automáticamente!")
