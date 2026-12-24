"""
Matriz de trazabilidad requerimiento → niveles de prueba (anexos/plan-pruebas-automatizadas.md, sección 9 y
anexo B; fase P6). Lee las etiquetas de las pruebas, sin correrlas (solo biblioteca estándar):

- backend (`*/tests*.py`): `@tag('RF05', 'unit' | 'integration' | 'regression' | 'smoke')` en la clase o el método.
  Sin `unit` ni `integration`, una SimpleTestCase cuenta como unitaria y el resto como de integración;
- Vitest (`frontend/src/**/*.test.ts(x)`): el RF en el título de los `describe` (o de la prueba). Los
  `*.integration.test.tsx` y el contrato con el esquema son de integración; el resto, unitarias;
- Playwright (`frontend/e2e/*.spec.ts` y `e2e-cp/`): etiquetas `@RF05`. `humo.spec.ts` es humo; el resto, E2E.

Una prueba etiquetada con un defecto (`regression`/`DEF-xx`) cuenta además como regresión. La consola de
plataforma queda fuera (no es parte del proyecto de título).

    python backend/quality/traceability.py            # imprime la matriz y falla si un RF tiene menos de 2 niveles
    python backend/quality/traceability.py --write    # además la escribe en anexos/matriz-trazabilidad.md
"""
import argparse
import ast
import re
import sys
from collections import defaultdict
from pathlib import Path

LEVELS = ('U', 'I', 'H', 'R', 'E')
LEVEL_NAMES = {'U': 'unitario', 'I': 'integración', 'H': 'humo', 'R': 'regresión', 'E': 'E2E'}
# Requerimientos implementados (anexo B). Los RF necesitan pruebas en al menos MIN_LEVELS niveles; los RNF se
# informan (RNF05, las métricas del modelo, solo tiene sentido como regresión).
REQUIREMENTS = {
    'RF01': 'Acceso y roles',
    'RF02': 'Aislamiento entre corredoras',
    'RF03': 'Personas',
    'RF04': 'Propiedades y gastos',
    'RF05': 'Contratos',
    'RF06': 'UF',
    'RF07': 'Registro de pagos y conciliación por cartola',
    'RF08': 'Multas, comprobantes y liquidaciones',
    'RF09': 'Scoring de morosidad',
    'RF11': 'Auditoría (historial y protección)',
    'RF12': 'Avisos de pago por correo y en la app',
    'RF13': 'Resumen (dashboard)',
    'RNF01': 'Cifrado en reposo',
    'RNF02': 'Seguridad',
    'RNF03': 'Rendimiento (carga)',
    'RNF04': 'Latencia del modelo',
    'RNF05': 'Métricas del modelo',
    'RNF06': 'UF de respaldo',
    'RNF07': 'Accesibilidad y móvil',
}
MIN_LEVELS = 2
REQ = re.compile(r'\b(R?NF\d{2}|RF\d{2})\b')
DEF = re.compile(r'\bDEF-\d{2}\b')


def _decorator_tags(node):
    tags = set()
    for decorator in node.decorator_list:
        if isinstance(decorator, ast.Call):
            name = getattr(decorator.func, 'id', None) or getattr(decorator.func, 'attr', None)
            if name == 'tag':
                tags |= {arg.value for arg in decorator.args if isinstance(arg, ast.Constant) and isinstance(arg.value, str)}
    return tags


def backend_tests(root):
    """(requerimiento, nivel, archivo) por cada prueba del backend."""
    rows = []
    for path in sorted(root.glob('backend/*/tests*.py')):
        if path.parent.name == 'backoffice':
            continue
        tree = ast.parse(path.read_text(encoding='utf-8'))
        classes = {node.name: node for node in tree.body if isinstance(node, ast.ClassDef)}

        def class_info(node, seen=()):
            tags, bases = _decorator_tags(node), [getattr(b, 'id', getattr(b, 'attr', '')) for b in node.bases]
            simple = 'SimpleTestCase' in bases
            for base in bases:
                if base in classes and base not in seen:
                    base_tags, base_simple = class_info(classes[base], seen + (node.name,))
                    tags, simple = tags | base_tags, simple or base_simple
            return tags, simple

        for node in classes.values():
            class_tags, simple = class_info(node)
            for item in node.body:
                if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)) and item.name.startswith('test'):
                    tags = class_tags | _decorator_tags(item)
                    levels = set()
                    if 'smoke' in tags:
                        levels.add('H')
                    elif 'unit' in tags or (simple and 'integration' not in tags):
                        levels.add('U')
                    else:
                        levels.add('I')
                    if 'regression' in tags or any(DEF.fullmatch(t) for t in tags):
                        levels.add('R')
                    for requirement in {t for t in tags if REQ.fullmatch(t)}:
                        rows += [(requirement, level, path) for level in levels]
    return rows


TITLE = re.compile(r'^\s*(describe|it|test)(?:\.each\([^\n]*?\))?\(\s*(["\'`])(.*?)\2', re.M)


def vitest_tests(root):
    rows = []
    for path in sorted((root / 'frontend' / 'src').rglob('*.test.ts*')):
        if 'backoffice' in path.parts:
            continue
        titles = TITLE.findall(path.read_text(encoding='utf-8'))
        requirements = {r for kind, _, title in titles if kind == 'describe' for r in REQ.findall(title)}
        level = 'I' if '.integration.' in path.name or path.name == 'contract.test.ts' else 'U'
        for kind, _, title in titles:
            if kind == 'describe':
                continue
            own = requirements | set(REQ.findall(title))
            levels = {level} | ({'R'} if DEF.search(title) else set())
            rows += [(requirement, lvl, path) for requirement in own for lvl in levels]
    return rows


TEST_TAGS = re.compile(r'^\s*test\(\s*(["\'`]).*?\1\s*,\s*\{\s*tag:\s*(\[[^\]]*\]|["\'][^"\']*["\'])', re.M)


def playwright_tests(root):
    rows = []
    frontend = root / 'frontend'
    for path in sorted([*frontend.glob('e2e/*.spec.ts'), *frontend.glob('e2e-cp/*.spec.ts')]):
        if path.name == 'consola.spec.ts':
            continue
        level = 'H' if path.name == 'humo.spec.ts' else 'E'
        for _, tags in TEST_TAGS.findall(path.read_text(encoding='utf-8')):
            found = re.findall(r'@([A-Z]+-?\d+)', tags)
            levels = {level} | ({'R'} if any(DEF.fullmatch(t) for t in found) else set())
            rows += [(t, lvl, path) for t in found if REQ.fullmatch(t) for lvl in levels]
    return rows


def matrix(root):
    counts = defaultdict(lambda: defaultdict(int))
    for requirement, level, _ in [*backend_tests(root), *vitest_tests(root), *playwright_tests(root)]:
        counts[requirement][level] += 1
    return counts


def problems_of(counts):
    problems = []
    for requirement, name in REQUIREMENTS.items():
        levels = [lvl for lvl in LEVELS if counts[requirement].get(lvl)]
        if requirement.startswith('RF') and len(levels) < MIN_LEVELS:
            problems.append(f'{requirement} {name}: pruebas en {len(levels)} nivel(es) ({", ".join(levels) or "ninguno"}); '
                            f'se piden al menos {MIN_LEVELS}.')
    return problems


def render(counts):
    lines = [
        '# Matriz de trazabilidad: requerimiento → niveles de prueba',
        '',
        'Generada por `backend/quality/traceability.py --write` a partir de las etiquetas de las pruebas (no se edita a mano).',
        'Cada celda es la cantidad de pruebas etiquetadas con el requerimiento en ese nivel: U unitario, I integración,',
        'H humo, R regresión (etiquetada con un defecto) y E E2E. Sin la consola de plataforma.',
        '',
        '| Requerimiento | U | I | H | R | E | Niveles |',
        '| :--- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ]
    for requirement, name in REQUIREMENTS.items():
        row = counts[requirement]
        cells = [str(row.get(level, 0) or '—') for level in LEVELS]
        lines.append(f'| {requirement} {name} | ' + ' | '.join(cells) + f' | {sum(1 for lvl in LEVELS if row.get(lvl))} |')
    others = sorted(set(counts) - set(REQUIREMENTS))
    if others:
        lines += ['', 'Otras etiquetas (no son requerimientos implementados del anexo B): ' + ', '.join(others) + '.']
    lines += ['', f'Criterio (sección 9): cada RF implementado tiene pruebas en al menos {MIN_LEVELS} niveles.', '']
    return '\n'.join(lines)


def main(argv=None):
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')  # la consola de Windows no es UTF-8
    parser = argparse.ArgumentParser(description='Matriz de trazabilidad requerimiento → niveles de prueba.')
    parser.add_argument('--root', default=str(Path(__file__).resolve().parents[2]), help='raíz del repositorio')
    parser.add_argument('--write', action='store_true', help='escribe anexos/matriz-trazabilidad.md')
    args = parser.parse_args(argv)
    root = Path(args.root)
    counts = matrix(root)
    text = render(counts)
    print(text)
    if args.write:
        (root / 'anexos' / 'matriz-trazabilidad.md').write_text(text, encoding='utf-8', newline='\n')
    problems = problems_of(counts)
    if problems:
        print('Requerimientos con pocos niveles de prueba:\n- ' + '\n- '.join(problems))
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
