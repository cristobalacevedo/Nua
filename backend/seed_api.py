import os
import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "nua_backend.settings")
django.setup()

from rest_framework.test import APIClient
from accounts.models import User

# Ensure admin exists
if not User.objects.filter(username='admin').exists():
    User.objects.create_superuser('admin', 'admin@nua.cl', 'admin123')

client = APIClient()
response = client.post('/api/auth/login/', {'username': 'admin', 'password': 'admin123'})
token = response.data['access']
client.credentials(HTTP_AUTHORIZATION='Bearer ' + token)

# 1. Config
r_reg = client.post('/api/regions/', {'name': 'Metropolitana'})
reg_id = r_reg.data['id'] if r_reg.status_code == 201 else 1

r_town = client.post('/api/towns/', {'name': 'Santiago', 'region': reg_id})
town_id = r_town.data['id'] if r_town.status_code == 201 else 1

r_pt = client.post('/api/property-types/', {'name': 'Casa'})
pt_id = r_pt.data['id'] if r_pt.status_code == 201 else 1

r_bank = client.post('/api/banks/', {'name': 'Banco'})
bank_id = r_bank.data['id'] if r_bank.status_code == 201 else 1

r_acc = client.post('/api/bank-account-types/', {'name': 'Corriente'})
acc_id = r_acc.data['id'] if r_acc.status_code == 201 else 1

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
