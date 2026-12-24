"""
Pruebas unitarias de las reglas alrededor del modelo (ml/services.py): nivel de riesgo por puntaje, factores
de riesgo y recomendación. El modelo se reemplaza por uno falso que devuelve la probabilidad indicada, así se
prueban las reglas y no el LightGBM (su regresión va aparte: anexos/plan-pruebas-automatizadas.md, sección 7.4).
"""
import json
from pathlib import Path
from unittest import mock

from django.test import SimpleTestCase, tag
from hypothesis import given, strategies as st

from ml.serializers import ScoringInputSerializer
from ml.services import ScoringService

TESTDATA = Path(__file__).resolve().parent.parent / 'testdata'

BASE = {
    'comuna': 'Providencia', 'tipo_propiedad': 'Departamento', 'monto_arriendo_clp': 450_000,
    'sueldo_liquido_clp': 1_800_000, 'duracion_meses': 12, 'edad_arrendatario': 35,
    'antiguedad_laboral_meses': 36, 'morosidad_previa_dicom': 0, 'atrasos_ultimos_6m': 0,
    'dias_atraso_promedio': 0,
}


class FakeModel:
    def __init__(self, probability):
        self.probability = probability
        self.rows = []

    def predict_proba(self, frame):
        self.rows.append(frame.iloc[0].to_dict())
        return [[1 - self.probability, self.probability]]


def predict(probability=0.1, **changes):
    service = ScoringService.get_instance()
    model = FakeModel(probability)
    with mock.patch.object(service, '_model', model):
        return service.predict({**BASE, **changes}), model



@tag('unit', 'RF09')
class RiskLevelTests(SimpleTestCase):
    def test_level_borders(self):
        cases = [(0.0, 100.0, 'Bajo'), (0.30, 70.0, 'Bajo'), (0.301, 69.9, 'Medio'), (0.60, 40.0, 'Medio'),
                 (0.601, 39.9, 'Alto'), (1.0, 0.0, 'Alto')]
        for probability, score, level in cases:
            with self.subTest(probability=probability):
                result, _ = predict(probability)
                self.assertEqual(result['risk_score'], score)
                self.assertEqual(result['risk_level'], level)

    def test_high_risk_flag_from_one_half(self):
        self.assertFalse(predict(0.4999)[0]['is_high_risk'])
        self.assertTrue(predict(0.5)[0]['is_high_risk'])

    @given(st.floats(min_value=0, max_value=1, allow_nan=False))
    def test_score_level_color_and_recommendation_agree(self, probability):
        result, _ = predict(probability)
        self.assertTrue(0 <= result['risk_score'] <= 100)
        level = 'Bajo' if result['risk_score'] >= 70 else 'Medio' if result['risk_score'] >= 40 else 'Alto'
        self.assertEqual(result['risk_level'], level)
        self.assertEqual(result['risk_color'], {'Bajo': 'success', 'Medio': 'warning', 'Alto': 'error'}[level])
        start = {'Bajo': 'Postulante con excelente', 'Medio': 'Riesgo moderado', 'Alto': 'Riesgo crítico'}[level]
        self.assertTrue(result['recommendation'].startswith(start))
        self.assertAlmostEqual(result['delinquency_percentage'], round(probability * 100, 2), places=2)


@tag('unit', 'RF10')
class RiskFactorTests(SimpleTestCase):
    def factors(self, **changes):
        return [(f['severity'], f['message']) for f in predict(**changes)[0]['risk_factors']]

    def test_a_clean_profile_has_a_single_low_factor(self):
        self.assertEqual([s for s, _ in self.factors()], ['low'])

    def test_rent_to_income_borders(self):
        cases = [(330_000, None), (331_000, 'medium'), (400_000, 'medium'), (401_000, 'high')]
        for rent, severity in cases:
            with self.subTest(rent=rent):
                found = [s for s, m in self.factors(monto_arriendo_clp=rent, sueldo_liquido_clp=1_000_000)
                         if m.startswith('Carga financiera')]
                self.assertEqual(found, [severity] if severity else [])

    def test_each_rule_on_its_border(self):
        cases = [
            ({'morosidad_previa_dicom': 1}, 'Registra antecedentes', 'high'),
            ({'atrasos_ultimos_6m': 1}, 'Historial reciente', None),
            ({'atrasos_ultimos_6m': 2}, 'Historial reciente', 'medium'),
            ({'atrasos_ultimos_6m': 3}, 'Historial reciente', 'high'),
            ({'dias_atraso_promedio': 9.9}, 'Días de atraso', None),
            ({'dias_atraso_promedio': 10}, 'Días de atraso', 'medium'),
            ({'antiguedad_laboral_meses': 6}, 'Baja estabilidad', None),
            ({'antiguedad_laboral_meses': 5}, 'Baja estabilidad', 'medium'),
        ]
        for changes, start, severity in cases:
            with self.subTest(changes=changes):
                found = [s for s, m in self.factors(**changes) if m.startswith(start)]
                self.assertEqual(found, [severity] if severity else [])

    def test_a_zero_salary_does_not_divide_by_zero(self):
        result, model = predict(sueldo_liquido_clp=0, monto_arriendo_clp=450_000)
        self.assertEqual(model.rows[0]['sueldo_liquido_clp'], 1)
        self.assertEqual(result['ratio_arriendo_sueldo'], 450_000)

    def test_the_region_comes_from_the_comuna_when_missing(self):
        _, model = predict(comuna='Providencia')
        self.assertEqual(model.rows[0]['region'], ScoringService.get_comuna_region_map()['Providencia'])
        _, model = predict(comuna='Providencia', region='Otra región')
        self.assertEqual(model.rows[0]['region'], 'Otra región')

    def test_the_model_receives_the_ratio_it_was_trained_with(self):
        _, model = predict(monto_arriendo_clp=500_000, sueldo_liquido_clp=1_500_000)
        self.assertEqual(model.rows[0]['ratio_arriendo_sueldo'], round(500_000 / 1_500_000, 4))


@tag('unit', 'RF09', 'DEF-17')
class ApplicantCoherenceTests(SimpleTestCase):
    """Los mismos casos que src/utils/scoring.test.ts (testdata/riesgo.json)."""

    def test_the_shared_table(self):
        table = json.loads((TESTDATA / 'riesgo.json').read_text(encoding='utf-8'))
        for case in table['cases']:
            with self.subTest(case['case']):
                serializer = ScoringInputSerializer(data={**table['base'], **case['changes']})
                serializer.is_valid()
                self.assertEqual(list(serializer.errors), [case['field']] if case['field'] else [])

    def test_the_defaults_and_the_examples_are_valid(self):
        from ml.views import PRESETS
        for inputs in ({}, *PRESETS.values()):
            with self.subTest(inputs.get('nombre', 'por defecto')):
                serializer = ScoringInputSerializer(data=inputs)
                self.assertTrue(serializer.is_valid(), serializer.errors)
