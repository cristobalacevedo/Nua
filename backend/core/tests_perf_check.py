"""
`perf/check_regression.py`: la regresión de rendimiento de cada noche (anexos/plan-pruebas-automatizadas.md,
sección 7.6). Sus reglas se prueban con resultados armados, sin correr la carga.
"""
import contextlib
import importlib.util
import io
import json
import tempfile
from pathlib import Path

from django.test import SimpleTestCase, tag

SCRIPT = Path(__file__).resolve().parent.parent / 'perf' / 'check_regression.py'
spec = importlib.util.spec_from_file_location('nua_perf_check', SCRIPT)
perf = importlib.util.module_from_spec(spec)
spec.loader.exec_module(perf)


def results(total_p95=230, predict_p95=45, n=5000, errors=0):
    return {
        'latency': {perf.PREDICT: {'n': 200, 'errors': 0, 'p95': predict_p95}},
        'load': {'TOTAL': {'n': n, 'errors': errors, 'p95': total_p95, 'throughput_rps': 80.0}},
    }


@tag('unit', 'RNF03', 'RNF04')
class PerformanceRegressionCheckTests(SimpleTestCase):
    def test_within_the_requirements_and_without_a_baseline(self):
        self.assertEqual(perf.check(results())[0], [])

    def test_requirement_limits(self):
        cases = {'RNF03': results(total_p95=500), 'RNF04': results(predict_p95=250),
                 'errores': results(errors=60, n=5000)}
        for expected, data in cases.items():
            with self.subTest(expected):
                problems, _ = perf.check(data)
                self.assertEqual(len(problems), 1, problems)
                self.assertIn(expected, problems[0])
        # Hasta el 1 % de errores se tolera (un reinicio de un worker).
        self.assertEqual(perf.check(results(errors=50, n=5000))[0], [])

    def test_more_than_thirty_percent_slower_than_the_last_measurement(self):
        before = results(total_p95=200, predict_p95=40)
        self.assertEqual(perf.check(results(total_p95=279, predict_p95=71), before)[0], [])
        problems, rows = perf.check(results(total_p95=281, predict_p95=73), before)
        self.assertEqual(len(problems), 2, problems)
        self.assertEqual(rows, [('carga p95 (TOTAL)', 200, 281), ('riesgo p95 sin carga', 40, 73)])

    def test_command_line_saves_the_baseline_only_when_it_passes(self):
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            good, bad, base = folder / 'bien.json', folder / 'mal.json', folder / 'base.json'
            good.write_text(json.dumps(results()), encoding='utf-8')
            bad.write_text(json.dumps(results(total_p95=900)), encoding='utf-8')
            with contextlib.redirect_stdout(io.StringIO()) as out:
                self.assertEqual(perf.main([str(bad), '--baseline', str(base), '--save-baseline', str(base)]), 1)
            self.assertIn('Sin medición anterior', out.getvalue())
            self.assertFalse(base.exists())
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(perf.main([str(good), '--baseline', str(base), '--save-baseline', str(base)]), 0)
            self.assertEqual(json.loads(base.read_text(encoding='utf-8')), results())
