from django.test import TestCase, tag
from organizations.testing import create_member, create_superuser_member, default_organization
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework import status
from .services import DEFAULT_COMUNA, ScoringService

@tag('RF09')
class ScoringServiceTestCase(TestCase):
    def setUp(self):
        self.service = ScoringService.get_instance()

    def test_singleton_instance(self):
        s1 = ScoringService.get_instance()
        s2 = ScoringService.get_instance()
        self.assertIs(s1, s2)
        self.assertIsNotNone(s1._model)

    def test_predict_solvent_profile(self):
        data = {
            "comuna": "Providencia",
            "region": "Región Metropolitana de Santiago",
            "tipo_propiedad": "Departamento",
            "monto_arriendo_clp": 650000,
            "sueldo_liquido_clp": 2600000,
            "duracion_meses": 12,
            "edad_arrendatario": 35,
            "antiguedad_laboral_meses": 40,
            "morosidad_previa_dicom": 0,
            "atrasos_ultimos_6m": 0,
            "dias_atraso_promedio": 0.0
        }
        res = self.service.predict(data)
        self.assertIn("risk_score", res)
        self.assertIn("delinquency_probability", res)
        self.assertIn("risk_level", res)
        # Un perfil solvente debe tener riesgo bajo o moderado y baja probabilidad de morosidad
        self.assertLess(res["delinquency_probability"], 0.35)
        self.assertGreaterEqual(res["risk_score"], 65.0)

    def test_predict_risky_profile(self):
        data = {
            "comuna": "Estación Central",
            "region": "Región Metropolitana de Santiago",
            "tipo_propiedad": "Departamento",
            "monto_arriendo_clp": 400000,
            "sueldo_liquido_clp": 750000,  # Ratio > 50%
            "duracion_meses": 12,
            "edad_arrendatario": 24,
            "antiguedad_laboral_meses": 3,
            "morosidad_previa_dicom": 1,
            "atrasos_ultimos_6m": 3,
            "dias_atraso_promedio": 19.0
        }
        res = self.service.predict(data)
        self.assertGreater(res["delinquency_probability"], 0.70)
        self.assertEqual(res["risk_level"], "Alto")
        self.assertTrue(res["is_high_risk"])
        self.assertTrue(len(res["risk_factors"]) >= 2)

    def test_default_comuna_is_known_by_model(self):
        known = self.service.get_known_categories()
        self.assertIn(DEFAULT_COMUNA, known["comuna"])

@tag('RF09')
class ScoringAPITestCase(TestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model

        # El scoring ya no es AllowAny: requiere sesión.
        self.client = APIClient()
        self.client.force_authenticate(user=create_member(username='broker', password='Br0ker!pass'))

    def test_scoring_requires_authentication(self):
        anonymous = APIClient()
        self.assertEqual(anonymous.get(reverse('ml:scoring-options')).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(anonymous.post(reverse('ml:scoring-predict'), {}, format='json').status_code,
                         status.HTTP_401_UNAUTHORIZED)

    def test_options_endpoint(self):
        url = reverse('ml:scoring-options')
        res = self.client.get(url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn("comunas", res.data)
        self.assertIn("presets", res.data)
        self.assertIn("solvente", res.data["presets"])
        self.assertIn("riesgoso", res.data["presets"])

    def test_predict_endpoint_success(self):
        url = reverse('ml:scoring-predict')
        payload = {
            "comuna": "Ñuñoa",
            "tipo_propiedad": "Departamento",
            "monto_arriendo_clp": 500000,
            "sueldo_liquido_clp": 2000000,
            "duracion_meses": 12,
            "edad_arrendatario": 30,
            "antiguedad_laboral_meses": 20,
            "morosidad_previa_dicom": 0,
            "atrasos_ultimos_6m": 0,
            "dias_atraso_promedio": 0.0
        }
        res = self.client.post(url, payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn("risk_score", res.data)
        self.assertIn("recommendation", res.data)

    def test_predict_endpoint_invalid_data(self):
        url = reverse('ml:scoring-predict')
        payload = {
            "monto_arriendo_clp": -500  # Inválido
        }
        res = self.client.post(url, payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_predict_endpoint_unknown_comuna(self):
        url = reverse('ml:scoring-predict')
        res = self.client.post(url, {"comuna": "Comuna Inventada"}, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("comuna", res.data)

    def test_predict_endpoint_unknown_region(self):
        url = reverse('ml:scoring-predict')
        payload = {"comuna": "Providencia", "region": "Región Metropolitana"}
        res = self.client.post(url, payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("region", res.data)

    def test_predict_endpoint_default_comuna(self):
        url = reverse('ml:scoring-predict')
        res = self.client.post(url, {}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["evaluated_features"]["comuna"], DEFAULT_COMUNA)
