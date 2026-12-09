"""
`quality/coverage_floors.py` y `quality/traceability.py` (anexos/plan-pruebas-automatizadas.md, sección 9, fase P6):
sus reglas se prueban con datos armados, sin correr la suite.
"""
import contextlib
import importlib.util
import io
import json
import tempfile
from pathlib import Path

from django.test import SimpleTestCase, tag

QUALITY = Path(__file__).resolve().parent.parent / 'quality'


def load(name):
    spec = importlib.util.spec_from_file_location(f'nua_quality_{name}', QUALITY / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


floors = load('coverage_floors')


def report(**percents):
    return {'files': {name: {'summary': {'percent_covered': value}} for name, value in percents.items()}}


@tag('unit')
class CoverageFloorTests(SimpleTestCase):
    def test_every_module_at_or_above_the_floor_passes(self):
        problems, lines = floors.check(report(**{'a.py': 95.0, 'b.py': 100.0}), modules=('a.py', 'b.py'))
        self.assertEqual(problems, [])
        self.assertEqual(len(lines), 2)

    def test_a_module_below_the_floor_or_missing_fails(self):
        problems, _ = floors.check(report(**{'a.py': 94.9}), modules=('a.py', 'b.py'))
        self.assertEqual(len(problems), 2)
        self.assertIn('a.py: 94.9 %', problems[0])
        self.assertIn('b.py: no está en el informe', problems[1])

    def test_windows_paths_in_the_report_are_matched(self):
        problems, _ = floors.check(report(**{'organizations\\rls.py': 100.0}), modules=('organizations/rls.py',))
        self.assertEqual(problems, [])

    def test_main_returns_one_when_a_floor_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'coverage.json'
            path.write_text(json.dumps(report(**{name: 99.0 for name in floors.CRITICAL})), encoding='utf-8')
            with contextlib.redirect_stdout(io.StringIO()) as out:
                self.assertEqual(floors.main([str(path)]), 0)
                self.assertEqual(floors.main([str(path), '--floor', '99.5']), 1)
        self.assertIn('Bajo el piso', out.getvalue())


trace = load('traceability')


def fake_repo(tmp, files):
    root = Path(tmp)
    for rel, text in files.items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf-8')
    return root


BACKEND = """
from django.test import SimpleTestCase, TestCase, tag

@tag('unit', 'RF05')
class A(SimpleTestCase):
    def test_one(self): pass

@tag('regression', 'DEF-03', 'RF05')
class B(TestCase):
    def test_two(self): pass
    @tag('RF07')
    def test_three(self): pass

class C(B):
    def test_inherits(self): pass
"""


@tag('unit')
class TraceabilityTests(SimpleTestCase):
    def test_backend_levels_come_from_tags_bases_and_inheritance(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = fake_repo(tmp, {'backend/properties/tests_x.py': BACKEND,
                                   'backend/backoffice/tests.py': BACKEND})  # la consola no cuenta
            counts = trace.matrix(root)
        # A: unitaria. B y C (hereda las etiquetas de B): integración y regresión. test_three suma RF07.
        self.assertEqual(dict(counts['RF05']), {'U': 1, 'I': 3, 'R': 3})
        self.assertEqual(dict(counts['RF07']), {'I': 1, 'R': 1})

    def test_vitest_and_playwright_levels(self):
        files = {
            'frontend/src/utils/x.test.ts':
                'describe("RF05 cuotas", () => {\n  it("suma", () => {});\n  it("DEF-11 no recalcula", () => {});\n});\n',
            'frontend/src/pages/P.integration.test.tsx': 'describe("RF07 pagos", () => {\n  it("registra", () => {});\n});\n',
            'frontend/e2e/flujo.spec.ts':
                'test("crea", { tag: ["@critical", "@RF05"] }, async () => {});\ntest("sin etiqueta", async () => {});\n',
            'frontend/e2e/humo.spec.ts': 'test("vive", { tag: ["@smoke", "@RF01"] }, async () => {});\n',
            'frontend/e2e/consola.spec.ts': 'test("staff", { tag: ["@RF01"] }, async () => {});\n',
        }
        with tempfile.TemporaryDirectory() as tmp:
            counts = trace.matrix(fake_repo(tmp, files))
        self.assertEqual(dict(counts['RF05']), {'U': 2, 'R': 1, 'E': 1})
        self.assertEqual(dict(counts['RF07']), {'I': 1})
        self.assertEqual(dict(counts['RF01']), {'H': 1})

    def test_a_requirement_with_a_single_level_fails_the_check(self):
        counts = {req: {'U': 1, 'I': 1} for req in trace.REQUIREMENTS}
        counts['RF06'] = {'I': 4}
        problems = trace.problems_of(counts)
        self.assertEqual(len(problems), 1)
        self.assertIn('RF06 UF: pruebas en 1 nivel(es) (I)', problems[0])
        # Los RNF se informan, no se exigen.
        counts['RF06'], counts['RNF05'] = {'U': 1, 'R': 1}, {'R': 2}
        self.assertEqual(trace.problems_of(counts), [])
        self.assertIn('| RF06 UF | 1 | — | — | 1 | — | 2 |', trace.render(counts))

