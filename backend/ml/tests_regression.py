"""
Regresión del modelo de morosidad (anexos/plan-pruebas-automatizadas.md, sección 7.4).

El dataset sintético y el `.pkl` están versionados, así que el modelo que usa la app se prueba en cada corrida:

- **Artefactos**: el `.pkl` y el CSV son los esperados, el generador reproduce el CSV y el entrenamiento
  reproduce el `.pkl` byte a byte (el modelo es auditable: sale del código y los datos del repo).
- **Métricas y referencias**: pisos de ROC-AUC y PR-AUC, 20 perfiles fijos y la latencia.
- **Lo que el modelo debería cumplir y hoy no** (DEF-14 a DEF-17): monotonía, comuna, edad, calibración y
  entradas incoherentes, como `expectedFailure`. Si un reentrenamiento lo corrige, la suite falla con
  "unexpected success" para que se quite la marca.
- **Equidad**: la tasa de falsas alarmas ("Alto" a quien paga) es pareja entre tramos de edad y regiones.

Todo usa el mismo split que `train_delinquency_model.py` (80/20, estratificado, `random_state=42`). La región
de cada comuna sale de `ml/data/chile_regions_towns.json`: el mapa de `ScoringService` se llena desde la base
y, en las pruebas, depende de qué comunas creó otra prueba.
"""
import contextlib
import hashlib
import io
import json
import shutil
import tempfile
import time
import unittest
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd
from django.conf import settings
from django.test import SimpleTestCase, tag
from sklearn.metrics import average_precision_score, precision_recall_fscore_support, roc_auc_score
from sklearn.model_selection import train_test_split

from ml.serializers import ScoringInputSerializer
from ml.services import ScoringService, level_of, score_of
from ml.views import PRESETS

BASE_DIR = Path(settings.BASE_DIR)
DATASET = BASE_DIR / 'ml' / 'data' / 'dataset_arriendos_morosidad_60k.csv'
MODEL = BASE_DIR / 'ml' / 'models' / 'modelo_morosidad_lightgbm.pkl'
TOWNS = BASE_DIR / 'ml' / 'data' / 'chile_regions_towns.json'

# Reentrenar cambia estos valores: actualizarlos es una decisión a propósito, junto con las referencias.
MODEL_VERSION = 'LightGBM Classifier 3d1bb9b61f74'
# Del contenido con fin de línea LF (como lo guarda git): Windows con core.autocrlf lo deja con CRLF.
DATASET_SHA256 = '9b92cd101f219ae1'

INPUTS = ['comuna', 'tipo_propiedad', 'monto_arriendo_clp', 'sueldo_liquido_clp', 'duracion_meses',
          'edad_arrendatario', 'antiguedad_laboral_meses', 'morosidad_previa_dicom', 'atrasos_ultimos_6m',
          'dias_atraso_promedio']
RANK = {'Bajo': 0, 'Medio': 1, 'Alto': 2}
# Una diferencia de probabilidad menor que esta no cuenta como cambio (ruido de los árboles).
TOLERANCE = 0.01

BASE_PROFILE = {
    'comuna': 'Ñuñoa', 'tipo_propiedad': 'Departamento', 'monto_arriendo_clp': 500_000,
    'sueldo_liquido_clp': 1_800_000, 'duracion_meses': 12, 'edad_arrendatario': 35, 'antiguedad_laboral_meses': 30,
    'morosidad_previa_dicom': 0, 'atrasos_ultimos_6m': 0, 'dias_atraso_promedio': 0.0,
}


def _preset(name):
    return {k: v for k, v in PRESETS[name].items() if k not in ('nombre', 'region')}


# 20 perfiles fijos: (nombre, cambios sobre BASE_PROFILE, probabilidad, nivel) con el modelo MODEL_VERSION.
REFERENCE = [
    ('preset solvente', _preset('solvente'), 0.0581, 'Bajo'),
    ('preset medio', _preset('medio'), 0.5523, 'Medio'),
    ('preset riesgoso', _preset('riesgoso'), 0.992, 'Alto'),
    ('base', {}, 0.1333, 'Bajo'),
    ('sueldo mínimo', {'sueldo_liquido_clp': 500_000, 'monto_arriendo_clp': 450_000}, 0.7861, 'Alto'),
    ('razón 0,33', {'sueldo_liquido_clp': 1_500_000, 'monto_arriendo_clp': 495_000}, 0.5962, 'Medio'),
    ('razón 0,41', {'sueldo_liquido_clp': 1_200_000, 'monto_arriendo_clp': 492_000}, 0.7046, 'Alto'),
    ('solo DICOM', {'morosidad_previa_dicom': 1}, 0.1979, 'Bajo'),
    ('2 atrasos, 10 días', {'atrasos_ultimos_6m': 2, 'dias_atraso_promedio': 10.0}, 0.1369, 'Bajo'),
    ('6 atrasos, 30 días', {'atrasos_ultimos_6m': 6, 'dias_atraso_promedio': 30.0}, 0.7085, 'Alto'),
    ('sin antigüedad', {'antiguedad_laboral_meses': 0}, 0.3943, 'Medio'),
    ('10 años de antigüedad', {'antiguedad_laboral_meses': 120}, 0.0333, 'Bajo'),
    ('18 años', {'edad_arrendatario': 18, 'antiguedad_laboral_meses': 6}, 0.1747, 'Bajo'),
    ('75 años', {'edad_arrendatario': 75}, 0.0878, 'Bajo'),
    ('6 meses de contrato', {'duracion_meses': 6}, 0.1333, 'Bajo'),
    ('36 meses de contrato', {'duracion_meses': 36}, 0.1333, 'Bajo'),
    ('casa', {'tipo_propiedad': 'Casa'}, 0.1333, 'Bajo'),
    ('Las Condes, arriendo alto', {'comuna': 'Las Condes', 'monto_arriendo_clp': 1_500_000,
                                   'sueldo_liquido_clp': 6_000_000}, 0.1888, 'Bajo'),
    ('Arica', {'comuna': 'Arica', 'monto_arriendo_clp': 380_000, 'sueldo_liquido_clp': 1_100_000}, 0.1966, 'Bajo'),
    ('todo en contra', {'sueldo_liquido_clp': 700_000, 'monto_arriendo_clp': 450_000, 'morosidad_previa_dicom': 1,
                        'atrasos_ultimos_6m': 5, 'dias_atraso_promedio': 25.0, 'antiguedad_laboral_meses': 2,
                        'edad_arrendatario': 22}, 0.994, 'Alto'),
]


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def text_sha256(path):
    """Hash de un archivo de texto sin importar el fin de línea: el generador escribe CRLF (el del módulo csv) y
    git guarda LF; según la configuración de quien lo saca del repo, queda con uno u otro."""
    return hashlib.sha256(Path(path).read_bytes().replace(b'\r\n', b'\n')).hexdigest()


@lru_cache(maxsize=None)
def regions():
    return {comuna: region['name'] for region in json.loads(TOWNS.read_text(encoding='utf-8'))
            for comuna in region['comunas']}


@lru_cache(maxsize=None)
def held_out():
    """El 20 % de prueba del entrenamiento: entradas tal como las recibe la API, la etiqueta y la probabilidad."""
    raw = pd.read_csv(DATASET)
    _, test = train_test_split(raw, test_size=0.20, random_state=42, stratify=raw['morosidad_6m'])
    frame = test.drop(columns=['id_contrato', 'morosidad_6m']).copy()
    for col in ('comuna', 'region', 'tipo_propiedad'):
        frame[col] = frame[col].astype('category')
    probability = ScoringService.get_instance()._model.predict_proba(frame)[:, 1]
    return test.reset_index(drop=True), test['morosidad_6m'].to_numpy(), probability


@lru_cache(maxsize=None)
def profiles(n=300):
    """Perfiles reales del conjunto de prueba (con su región), para variar una entrada a la vez."""
    test, _, _ = held_out()
    rows = test[INPUTS].sample(n, random_state=7).to_dict('records')
    return tuple({**row, 'region': regions()[row['comuna']]} for row in rows)


def probabilities(rows):
    return np.array(ScoringService.get_instance().probabilities(
        [{**row, 'region': regions()[row['comuna']]} for row in rows]))


def levels(probs):
    return np.vectorize(lambda p: RANK[level_of(score_of(p))])(probs)


def sweep(feature, values, base_rows):
    """Probabilidad de cada perfil (fila) con cada valor de la entrada (columna)."""
    rows = [{**row, feature: value} for row in base_rows for value in values]
    return probabilities(rows).reshape(len(base_rows), len(values))


def monotonicity_violations(feature, values, direction):
    """Proporción de perfiles cuyo riesgo baja (direction=1) o sube (direction=-1) más que TOLERANCE en algún paso."""
    steps = np.diff(sweep(feature, values, profiles()), axis=1) * direction
    return float((steps < -TOLERANCE).any(axis=1).mean())


def oracle_score(row):
    """
    El puntaje latente con que `generate_rental_dataset.py` decide la morosidad, sin su ruido N(0; 0,5): el mejor
    predictor posible con estas entradas. Fija el techo de cualquier modelo entrenado con este dataset.
    """
    ratio = row['ratio_arriendo_sueldo']
    z = -4.2 + (2.6 if ratio > 0.45 else 1.6 if ratio > 0.38 else 0.8 if ratio > 0.32 else -0.6)
    z += 2.1 if row['morosidad_previa_dicom'] == 1 else 0
    z += 2.3 if row['atrasos_ultimos_6m'] >= 3 else 0.9 if row['atrasos_ultimos_6m'] >= 1 else 0
    z += 1.4 if row['dias_atraso_promedio'] > 15 else 0
    z += 0.9 if row['antiguedad_laboral_meses'] < 6 else -0.7 if row['antiguedad_laboral_meses'] > 36 else 0
    z += 0.4 if row['edad_arrendatario'] < 25 else -0.3 if row['edad_arrendatario'] > 45 else 0
    return z


def best_f1(labels, scores):
    """(umbral, precisión, sensibilidad, F1) del umbral con mejor F1."""
    best = (0.0, 0.0, 0.0, 0.0)
    for threshold in np.unique(np.quantile(scores, np.linspace(0.5, 0.995, 200))):
        precision, recall, f1, _ = precision_recall_fscore_support(labels, scores >= threshold, average='binary',
                                                                   zero_division=0)
        if f1 > best[3]:
            best = (float(threshold), float(precision), float(recall), float(f1))
    return best


@tag('regression', 'ml', 'RF09')
class ModelArtifactTests(SimpleTestCase):
    def test_the_model_version_is_pinned(self):
        self.assertEqual(ScoringService.get_instance().model_version, MODEL_VERSION,
                         'El .pkl cambió: si se reentrenó a propósito, actualiza MODEL_VERSION y REFERENCE.')

    def test_the_dataset_is_pinned(self):
        self.assertEqual(text_sha256(DATASET)[:16], DATASET_SHA256)

    def test_the_generator_reproduces_the_dataset(self):
        import generate_rental_dataset

        with tempfile.TemporaryDirectory() as folder, contextlib.redirect_stdout(io.StringIO()):
            path = Path(folder) / 'dataset.csv'
            generate_rental_dataset.generate_rental_dataset(output_path=str(path))
            self.assertEqual(text_sha256(path), text_sha256(DATASET))

    def test_training_reproduces_the_model(self):
        """El .pkl que usa la app sale del script y el dataset del repo, byte a byte."""
        import joblib

        import train_delinquency_model

        folder = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, folder, ignore_errors=True)
        model, metadata = Path(folder) / 'modelo.pkl', Path(folder) / 'metadata.joblib'
        with contextlib.redirect_stdout(io.StringIO()):
            train_delinquency_model.train_model(data_path=str(DATASET), model_output_path=str(model),
                                                metadata_output_path=str(metadata))
        self.assertEqual(sha256(model), sha256(MODEL))
        shipped = ScoringService.get_instance()._metadata
        self.assertEqual(joblib.load(metadata)['metrics'], shipped['metrics'])

    def test_the_comunas_offered_are_the_ones_the_model_knows(self):
        """El formulario ofrece las comunas del catálogo: una que el modelo no conozca daría 400."""
        known = ScoringService.get_instance().get_known_categories()
        self.assertEqual(set(regions()), known['comuna'])
        self.assertEqual(set(regions().values()), known['region'])


@tag('regression', 'ml', 'RF09', 'RNF05', 'RNF04')
class ModelMetricTests(SimpleTestCase):
    def test_ranking_metrics_floor(self):
        _, labels, probability = held_out()
        self.assertGreaterEqual(roc_auc_score(labels, probability), 0.91)
        self.assertGreaterEqual(average_precision_score(labels, probability), 0.70)

    def test_classification_metrics_do_not_regress(self):
        """
        DEF-14 (RNF05: precisión ≥ 80 % y F1 ≥ 0,75) se mide, no se exige: es inalcanzable con este dataset (ver
        la prueba siguiente). Se protege lo que hay: con el umbral 0,5 de la API (precisión 0,488, sensibilidad
        0,809, F1 0,609) y con el umbral de mejor F1 (0,679).
        """
        _, labels, probability = held_out()
        precision, recall, f1, _ = precision_recall_fscore_support(labels, probability >= 0.5, average='binary')
        self.assertGreaterEqual(precision, 0.47)
        self.assertGreaterEqual(recall, 0.79)
        self.assertGreaterEqual(f1, 0.59)
        self.assertGreaterEqual(best_f1(labels, probability)[3], 0.66)

    def test_rnf05_is_out_of_reach_even_for_the_generator_formula(self):
        """
        Techo de cualquier modelo entrenado con este dataset: la fórmula exacta del generador, sin su ruido, no
        llega a F1 0,75 ni a precisión 0,80 con sensibilidad de 0,5 o más. RNF05 no se puede cumplir cambiando el
        modelo: hay que cambiar los datos (o el requisito).
        """
        test, labels, probability = held_out()
        oracle = test.apply(oracle_score, axis=1).to_numpy()
        self.assertGreater(roc_auc_score(labels, oracle), roc_auc_score(labels, probability))
        _, _, _, f1 = best_f1(labels, oracle)
        self.assertLess(f1, 0.75)
        precision_at_half_recall = max(
            precision_recall_fscore_support(labels, oracle >= t, average='binary', zero_division=0)[0]
            for t in np.unique(oracle)
            if (labels[oracle >= t] == 1).sum() >= 0.5 * labels.sum())
        self.assertLess(precision_at_half_recall, 0.80)

    def test_reference_predictions(self):
        rows = [{**BASE_PROFILE, **changes} for _, changes, _, _ in REFERENCE]
        for (name, _, expected, level), probability in zip(REFERENCE, probabilities(rows)):
            with self.subTest(name):
                self.assertAlmostEqual(probability, expected, delta=0.01)
                self.assertEqual(level_of(score_of(probability)), level)

    def test_inference_latency(self):
        """RNF04 pide menos de 250 ms al endpoint; la inferencia de una fila debe tomar menos de 50 ms."""
        service = ScoringService.get_instance()
        profile = {**BASE_PROFILE, 'region': regions()[BASE_PROFILE['comuna']]}
        service.predict(profile)
        timings = []
        for _ in range(20):
            started = time.perf_counter()
            service.predict(profile)
            timings.append(time.perf_counter() - started)
        self.assertLess(sorted(timings)[len(timings) // 2] * 1000, 50)


@tag('regression', 'ml', 'RF09', 'DEF-15')
class ModelMonotonicityTests(SimpleTestCase):
    """Más señales de riesgo nunca deben bajar el riesgo, y más solvencia nunca subirlo (variando una a la vez)."""

    def test_dicom_never_lowers_the_risk(self):
        self.assertEqual(monotonicity_violations('morosidad_previa_dicom', [0, 1], 1), 0.0)

    @unittest.expectedFailure  # DEF-15: hoy en el 10 % de los perfiles
    def test_more_late_payments_never_lower_the_risk(self):
        self.assertEqual(monotonicity_violations('atrasos_ultimos_6m', range(0, 7), 1), 0.0)

    @unittest.expectedFailure  # DEF-15: hoy en el 11 % de los perfiles
    def test_more_days_late_never_lower_the_risk(self):
        self.assertEqual(monotonicity_violations('dias_atraso_promedio', [0, 5, 10, 15, 20, 30], 1), 0.0)

    @unittest.expectedFailure  # DEF-15: hoy en el 68 % de los perfiles
    def test_a_higher_salary_never_raises_the_risk(self):
        salaries = [500_000, 800_000, 1_200_000, 1_800_000, 2_500_000, 4_000_000]
        self.assertEqual(monotonicity_violations('sueldo_liquido_clp', salaries, -1), 0.0)

    @unittest.expectedFailure  # DEF-15: hoy en el 39 % de los perfiles
    def test_more_job_tenure_never_raises_the_risk(self):
        self.assertEqual(monotonicity_violations('antiguedad_laboral_meses', [0, 6, 12, 24, 48, 96], -1), 0.0)


@tag('regression', 'ml', 'RF09', 'DEF-15')
class ModelInvarianceTests(SimpleTestCase):
    @unittest.expectedFailure  # DEF-15: hoy cambia en el 72 % de los perfiles; el preset "medio" va de 2 % a 87 %
    def test_the_comuna_does_not_change_the_level(self):
        """
        En el generador la comuna no influye en la morosidad (solo en el precio): el mismo postulante no debería
        cambiar de nivel por arrendar en otra comuna.
        """
        comunas = sorted(regions())
        base_rows = profiles()[:100]
        levels_by_comuna = levels(sweep('comuna', comunas, base_rows))
        changed = (levels_by_comuna != levels_by_comuna[:, :1]).any(axis=1)
        self.assertEqual(float(changed.mean()), 0.0)

    @unittest.expectedFailure  # DEF-15 (Ley 21.719): hoy cambia en el 9 % de los perfiles
    def test_the_age_does_not_change_the_level(self):
        """La edad no debería decidir el nivel. El generador la penaliza y el modelo lo aprendió."""
        by_age = levels(sweep('edad_arrendatario', [20, 30, 45, 60], profiles()))
        changed = (by_age != by_age[:, :1]).any(axis=1)
        self.assertEqual(float(changed.mean()), 0.0)


@tag('regression', 'ml', 'RF09', 'DEF-16')
class ModelCalibrationTests(SimpleTestCase):
    @unittest.expectedFailure  # DEF-16: hoy ECE 0,130 y probabilidad media 22,6 % con una tasa real de 9,5 %
    def test_probabilities_are_calibrated(self):
        """El "% de morosidad" que muestra la app debe ser una probabilidad: ECE ≤ 0,05 y la media ≈ la tasa real."""
        _, labels, probability = held_out()
        bins = np.minimum((probability * 10).astype(int), 9)
        ece = sum(abs(probability[bins == b].mean() - labels[bins == b].mean()) * (bins == b).mean()
                  for b in range(10) if (bins == b).any())
        self.assertLessEqual(ece, 0.05)
        self.assertAlmostEqual(probability.mean(), labels.mean(), delta=0.02)


@tag('regression', 'ml', 'RF09')
class ModelFairnessTests(SimpleTestCase):
    """
    Falsas alarmas: la proporción de arrendatarios que pagan y el modelo deja en "Alto". Es el error que perjudica
    al postulante (se le rechaza sin motivo); se compara entre grupos del conjunto de prueba. Hoy: 6,4 % a 7,7 %
    por edad y 6,1 % a 9,0 % por región.
    """

    def false_alarm_rates(self, groups):
        _, labels, probability = held_out()
        alto = levels(probability) == RANK['Alto']
        rates = {}
        for group in np.unique(groups):
            payers = (groups == group) & (labels == 0)
            if payers.sum() >= 400:
                rates[group] = float(alto[payers].mean())
        return rates

    def test_false_alarms_are_similar_across_age_groups(self):
        test, _, _ = held_out()
        age = test['edad_arrendatario'].to_numpy()
        groups = np.select([age < 25, age < 35, age < 50], ['<25', '25-34', '35-49'], '50+')
        rates = self.false_alarm_rates(groups)
        self.assertEqual(len(rates), 4)
        self.assertLessEqual(max(rates.values()) - min(rates.values()), 0.05, rates)

    def test_false_alarms_are_similar_across_regions(self):
        test, _, _ = held_out()
        rates = self.false_alarm_rates(test['region'].to_numpy())
        self.assertGreaterEqual(len(rates), 5)
        self.assertLessEqual(max(rates.values()) - min(rates.values()), 0.05, rates)


@tag('regression', 'ml', 'RF09', 'DEF-17')
class ScoringInputCoherenceTests(SimpleTestCase):
    """Entradas que no pueden darse juntas deben rechazarse (400), no evaluarse."""

    def is_valid(self, **changes):
        return ScoringInputSerializer(data={**BASE_PROFILE, **changes}).is_valid()

    def test_the_base_profile_is_valid(self):
        self.assertTrue(self.is_valid())

    @unittest.expectedFailure  # DEF-17: hoy evalúa un sueldo de $1 (razón arriendo/sueldo de 500.000)
    def test_a_salary_of_one_peso_is_rejected(self):
        self.assertFalse(self.is_valid(sueldo_liquido_clp=1))

    @unittest.expectedFailure  # DEF-17: hoy evalúa días de atraso sin atrasos
    def test_days_late_without_late_payments_are_rejected(self):
        self.assertFalse(self.is_valid(atrasos_ultimos_6m=0, dias_atraso_promedio=10.0))
