"""Fase 6 del Libro: gastos por rango de fechas (B6) y evaluaciones de riesgo guardadas (B7)."""
from datetime import date, datetime, timezone as dt_timezone
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, tag
from organizations.testing import create_member, default_organization
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

from core.models import Bank, BankAccountType, Town
from people.models import Person
from .models import Expense, Payment, Property, PropertyType, Rental, RiskAssessment

User = get_user_model()

INPUTS = {
    'comuna': 'Ñuñoa', 'region': 'Región Metropolitana de Santiago', 'tipo_propiedad': 'Departamento',
    'monto_arriendo_clp': 480000, 'sueldo_liquido_clp': 1170000, 'duracion_meses': 12, 'edad_arrendatario': 27,
    'antiguedad_laboral_meses': 5, 'morosidad_previa_dicom': 0, 'atrasos_ultimos_6m': 3, 'dias_atraso_promedio': 6,
}


def frozen(*utc_args):
    return mock.patch('django.utils.timezone.now', return_value=datetime(*utc_args, tzinfo=dt_timezone.utc))


class Base(TestCase):
    def setUp(self):
        cache.clear()
        uf_patch = mock.patch('core.uf_utils.get_uf_value', return_value=40000.0)
        uf_patch.start()
        self.addCleanup(uf_patch.stop)
        self.user = create_member(username='broker', password='Br0ker!pass')
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.common = dict(email='p@ex.com', phone='+56911111111', bank=Bank.objects.create(name='Banco'),
                           bank_account_type=BankAccountType.objects.create(name='Vista'), account_num='1')
        self.landlord = Person.objects.create(organization=default_organization(), rut='11111111-1', name='Dueña', surname='A', type='landlord', **self.common)
        self.tenant = Person.objects.create(organization=default_organization(), rut='12345678-5', name='Camila', surname='Rojas', type='tenant', **self.common)
        self.town = Town.objects.create(name='Ñuñoa')
        self.prop = Property.objects.create(street_name='Av. Italia', num1='1420', town=self.town, landlord=self.landlord,
                                            property_type=PropertyType.objects.create(name='Departamento'), size=52)


@tag('RF04')
class ExpenseFilterTests(Base):
    """B6: gastos por rango de fechas, con los datos de la propiedad."""

    def test_date_range_and_property_detail(self):
        for day, amount in [(date(2026, 8, 30), 1), (date(2026, 9, 1), 2), (date(2026, 11, 7), 3)]:
            Expense.objects.create(property=self.prop, description='Gasto', category='Reparación', amount=amount, date=day)
        response = self.client.get(reverse('expense-list'), {'date__gte': '2026-09-01', 'date__lte': '2026-11-30'})
        self.assertEqual([e['amount'] for e in response.data['results']], [3, 2])
        self.assertEqual(response.data['results'][0]['property_detail'], {
            'id': str(self.prop.public_id), 'address': 'Av. Italia 1420', 'unit': '', 'town': 'Ñuñoa',
            'landlord': {'id': str(self.landlord.public_id), 'full_name': 'Dueña A'},
        })

    def test_receipt_is_uploaded_and_kept_when_the_expense_is_deleted(self):
        import io
        import os
        import shutil
        import tempfile
        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings
        from PIL import Image

        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, ignore_errors=True)
        buffer = io.BytesIO()
        Image.new('RGB', (4, 3), 'white').save(buffer, format='PNG')
        with override_settings(MEDIA_ROOT=media):
            response = self.client.post(reverse('expense-list'), {
                'property': str(self.prop.public_id), 'description': 'Gasfiter', 'category': 'Reparación', 'amount': 35000,
                'date': '2026-11-01', 'invoice_image': SimpleUploadedFile('boleta.png', buffer.getvalue(), 'image/png'),
            }, format='multipart')
            self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
            path = Expense.objects.get(public_id=response.data['id']).invoice_image.path
            self.assertTrue(os.path.exists(path))
            self.client.delete(reverse('expense-detail', args=[response.data['id']]))
            # Eliminación lógica (RF11): la boleta queda con el gasto, que ya no se ve, hasta la retención.
            self.assertTrue(os.path.exists(path))
            self.assertFalse(Expense.objects.filter(public_id=response.data['id']).exists())

    @tag('regression', 'DEF-05')
    def test_future_date_is_rejected(self):
        with frozen(2026, 11, 9, 15, 0):
            response = self.client.post(reverse('expense-list'), {
                'property': str(self.prop.public_id), 'description': 'Gasfiter', 'category': 'Reparación', 'amount': 35000,
                'date': '2026-11-10',
            }, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('futura', str(response.data['date']))


@tag('RF09')
class RiskAssessmentTests(Base):
    """B7: el backend calcula y guarda la evaluación, la asocia al contrato y la muestra en el Resumen."""

    def post(self, **data):
        return self.client.post(reverse('risk-assessment-list'), {'inputs': INPUTS, **data}, format='json')

    def test_create_runs_the_model_and_stores_inputs_result_and_version(self):
        # El resultado lo calcula el backend: lo que mande el cliente se ignora.
        response = self.post(person=str(self.tenant.public_id), score=99, level='Bajo')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        data = response.data
        self.assertEqual(data['level'], 'Alto')
        self.assertLess(data['score'], 40)
        self.assertAlmostEqual(data['rent_to_income'], 480000 / 1170000, places=3)
        self.assertTrue(data['model_version'].startswith('LightGBM'))
        self.assertEqual(data['person_detail'], {'id': str(self.tenant.public_id), 'full_name': 'Camila Rojas'})
        self.assertEqual(data['inputs']['comuna'], 'Ñuñoa')
        self.assertTrue(data['factors'])
        saved = RiskAssessment.objects.get(public_id=data['id'])
        self.assertEqual((saved.created_by, saved.inputs['monto_arriendo_clp']), (self.user, 480000))

    def test_validation_of_person_rental_and_inputs(self):
        rental = Rental.objects.create(property=self.prop, tenant=self.tenant, price_clp=480000, duration_months=12,
                                       start_date=date(2026, 9, 1))
        other = Person.objects.create(organization=default_organization(), rut='22222222-2', name='Otra', surname='B', type='tenant', **self.common)
        self.assertIn('person', self.post(person=str(self.landlord.public_id)).data)
        self.assertIn('rental', self.post(person=str(other.public_id), rental=str(rental.public_id)).data)
        bad = self.client.post(reverse('risk-assessment-list'), {'inputs': {**INPUTS, 'comuna': 'Atlántida'}}, format='json')
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)
        # Solo con el contrato, la persona es su arrendatario; sin persona, queda como postulante.
        self.assertEqual(self.post(rental=str(rental.public_id)).data['person'], str(self.tenant.public_id))
        self.assertIsNone(self.post().data['person'])
        self.assertEqual(self.client.get(reverse('risk-assessment-list'), {'rental': str(rental.public_id)}).data['count'], 1)

    def test_new_rental_takes_the_tenants_recent_assessment(self):
        old = RiskAssessment.objects.create(person=self.tenant, inputs=INPUTS, score=80, probability=0.2, level='Bajo',
                                            rent_to_income=0.3, recommendation='', model_version='v')
        RiskAssessment.objects.filter(pk=old.pk).update(created_at=datetime(2026, 1, 1, tzinfo=dt_timezone.utc))
        recent = self.post(person=str(self.tenant.public_id)).data['id']
        with frozen(2026, 11, 9, 15, 0):
            RiskAssessment.objects.filter(public_id=recent).update(created_at=datetime(2026, 11, 1, tzinfo=dt_timezone.utc))
            response = self.client.post(reverse('rental-list'), {
                'property': str(self.prop.public_id), 'tenant': str(self.tenant.public_id), 'price_clp': 480000, 'duration_months': 12,
                'start_date': '2026-11-09',
            }, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(str(RiskAssessment.objects.get(public_id=recent).rental.public_id), response.data['id'])
        self.assertIsNone(RiskAssessment.objects.get(pk=old.pk).rental_id)

    def test_summary_receivables_show_the_risk_level(self):
        rental = Rental.objects.create(property=self.prop, tenant=self.tenant, price_clp=480000, duration_months=12,
                                       start_date=date(2026, 9, 10))
        Payment.objects.create(rental=rental, due_date=date(2026, 11, 10), amount=480000)
        with frozen(2026, 11, 9, 15, 0):
            before = self.client.get(reverse('dashboard-stats-list')).data['receivables'][0]['risk_level']
            self.post(person=str(self.tenant.public_id))  # sin contrato: vale la última del arrendatario
            by_person = self.client.get(reverse('dashboard-stats-list')).data['receivables'][0]['risk_level']
        self.assertIsNone(before)
        self.assertEqual(by_person, 'Alto')

    def test_assessments_are_not_editable(self):
        created = self.post(person=str(self.tenant.public_id)).data['id']
        url = reverse('risk-assessment-detail', args=[created])
        self.assertEqual(self.client.patch(url, {'level': 'Bajo'}, format='json').status_code,
                         status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_204_NO_CONTENT)

    def test_requires_authentication(self):
        self.assertEqual(APIClient().get(reverse('risk-assessment-list')).status_code, status.HTTP_401_UNAUTHORIZED)
