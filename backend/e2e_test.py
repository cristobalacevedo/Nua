import os
import django
from django.test import TestCase
from rest_framework.test import APIClient
from django.contrib.auth import get_user_model

class NuaE2EFlowTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = get_user_model().objects.create_superuser('admin_e2e', 'admin@e2e.cl', 'admin123')
        
        # 1. Login (E2E start)
        response = self.client.post('/api/auth/login/', {'username': 'admin_e2e', 'password': 'admin123'})
        self.token = response.data['access']
        self.client.credentials(HTTP_AUTHORIZATION='Bearer ' + self.token)
        
    def test_full_business_flow(self):
        # 1. Crear Configuración Core
        r_region = self.client.post('/api/regions/', {'name': 'Metropolitana'})
        self.assertEqual(r_region.status_code, 201)
        region_id = r_region.data['id']
        
        r_town = self.client.post('/api/towns/', {'name': 'Santiago', 'region': region_id})
        self.assertEqual(r_town.status_code, 201)
        town_id = r_town.data['id']
        
        r_pt = self.client.post('/api/property-types/', {'name': 'Casa'})
        self.assertEqual(r_pt.status_code, 201)
        pt_id = r_pt.data['id']
        
        # Crear Banco
        r_bank = self.client.post('/api/banks/', {'name': 'Banco'})
        bank_id = r_bank.data['id'] if r_bank.status_code == 201 else 1

        r_acc_type = self.client.post('/api/bank-account-types/', {'name': 'Corriente'})
        acc_type_id = r_acc_type.data['id'] if r_acc_type.status_code == 201 else 1

        # 2. Crear Personas (Landlord y Tenant) usando la nueva tabla unificada
        r_landlord = self.client.post('/api/people/', {
            'rut': '12345678-5', 'type': 'landlord', 'name': 'Don', 'surname': 'Barriga', 'email': 'd@b.com',
            'bank': bank_id, 'bank_account_type': acc_type_id, 'phone': '+56912345678', 'account_num': '123456'
        })
        self.assertEqual(r_landlord.status_code, 201, r_landlord.data)
        landlord_id = r_landlord.data['id']
        
        r_tenant = self.client.post('/api/people/', {
            'rut': '11111111-1', 'type': 'tenant', 'name': 'Don', 'surname': 'Ramon', 'email': 'd@r.com',
            'bank': bank_id, 'bank_account_type': acc_type_id, 'phone': '+56987654321', 'account_num': '654321'
        })
        self.assertEqual(r_tenant.status_code, 201, r_tenant.data)
        tenant_id = r_tenant.data['id']
        
        # 3. Crear Propiedad
        r_prop = self.client.post('/api/properties/', {
            'street_name': 'Vecindad', 'num1': '71', 'town': town_id, 'property_type': pt_id, 
            'landlord': landlord_id, 'available': True, 'price_clp': 1000, 'size': 50, 'total_size': 50, 'rooms': 2, 'bathrooms': 1
        })
        self.assertEqual(r_prop.status_code, 201, r_prop.data)
        prop_id = r_prop.data['id']
        
        # 4. Crear Arriendo (Esto debería gatillar el bulk_create de Pagos y cambiar la disponibilidad de la Propiedad)
        r_rental = self.client.post('/api/rentals/', {
            'property': prop_id, 'tenant': tenant_id, 'start_date': '2026-01-01', 
            'duration_months': 14, 'price_clp': 1000, 'active': True
        })
        self.assertEqual(r_rental.status_code, 201)
        
        # 5. Verificar que la propiedad ya no está disponible
        r_prop_check = self.client.get(f'/api/properties/{prop_id}/')
        self.assertEqual(r_prop_check.data['available'], False)
        
        # 6. Verificar pagos generados automáticamente
        r_payments = self.client.get('/api/payments/')
        self.assertEqual(r_payments.status_code, 200)
        self.assertEqual(r_payments.data['count'], 14) # Deberían haberse generado 14 pagos
        
        # 7. Consultar Dashboard Stats
        r_dash = self.client.get('/api/dashboard-stats/')
        self.assertEqual(r_dash.status_code, 200)
        
        # 1 Propiedad en total, 1 arrendada = 100% ocupación
        self.assertEqual(r_dash.data['kpis']['total_properties'], 1)
        self.assertEqual(r_dash.data['kpis']['occupancy_rate'], 100.0)
