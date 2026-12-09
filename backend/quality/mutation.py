"""
Pruebas de mutación del backend (anexos/plan-pruebas-automatizadas.md, sección 9, fase P6) con mutmut 2.

mutmut cambia el código (un `<` por `<=`, un `True` por `False`, una constante…) y corre las pruebas: un mutante
"muerto" es uno que alguna prueba detecta. El puntaje de un módulo es muertos / (muertos + sobrevivientes); cada
módulo de MODULES debe llegar a FLOOR %. Para cada uno se corren solo las pruebas que lo ejercen, una vez por
mutante.

Se mide en los módulos de reglas puras (RUT, cuotas, rangos de rol, suscripciones y límites del plan). Las vistas,
el aislamiento (scoping) y la RLS se prueban con la matriz de acceso y la de la RLS, que tardan minutos por corrida:
mutarlas pediría días.

**mutmut escribe cada mutante en el archivo.** Corre solo en una copia desechable del código (el runner del CI, o un
contenedor con una copia). Pide --copia-desechable para confirmarlo:

    pip install -r requirements-dev.txt
    python quality/mutation.py --copia-desechable [--modulo core/utils.py] [--informe mutacion.md]

En local, con el stack de desarrollo arriba (contenedor aparte con una copia de backend/, base nua_dev):

    docker run --rm --network nua_nua_network --entrypoint sh -e DB_HOST=db -e DB_NAME=nua_dev -e DB_USER=nua_user \\
      -e DB_PASSWORD=... -e DEBUG=True -e SECRET_KEY=mutacion -v "$PWD/backend:/src:ro" nua-backend \\
      -c 'cp -r /src /work && cd /work && pip install -q -r requirements-dev.txt && python quality/mutation.py --copia-desechable'
"""
import argparse
import os
import sqlite3
import subprocess
import sys
from pathlib import Path

FLOOR = 80.0
BACKEND = Path(__file__).resolve().parents[1]
# Módulo → pruebas que lo ejercen (etiquetas de manage.py test).
MODULES = {
    'core/utils.py': ['core.tests_unit', 'core.tests', 'people.tests.PersonValidationTests'],
    'properties/installments.py': ['properties.tests_unit'],
    'accounts/permissions.py': ['accounts.tests_unit', 'accounts.tests.UserAuthorizationTests', 'organizations.tests_roles'],
    'organizations/subscriptions.py': ['organizations.tests_unit', 'organizations.tests_plans.SubscriptionAccessTests',
                                       'organizations.tests_plans.TransitionTests'],
    'organizations/plans.py': ['organizations.tests_unit', 'organizations.tests_plans'],
}
KILLED = ('ok_killed', 'ok_suspicious', 'bad_timeout')  # una prueba que se cuelga también lo detecta
SURVIVED = ('bad_survived',)


def runner(labels):
    return f"python manage.py test {' '.join(labels)} --noinput --keepdb --failfast"


def run_module(module, labels):
    """Corre mutmut sobre un módulo y devuelve (muertos, sobrevivientes, diffs de los sobrevivientes)."""
    cache = BACKEND / '.mutmut-cache'
    if cache.exists():
        cache.unlink()
    subprocess.run(['mutmut', 'run', '--paths-to-mutate', module, '--tests-dir', module.split('/')[0],
                    '--runner', runner(labels), '--no-progress'], cwd=BACKEND, check=False)
    with sqlite3.connect(cache) as db:
        rows = db.execute('SELECT id, status FROM Mutant').fetchall()
    killed = sum(1 for _, status in rows if status in KILLED)
    survivors = [mutant for mutant, status in rows if status in SURVIVED]
    diffs = [subprocess.run(['mutmut', 'show', str(mutant)], cwd=BACKEND, capture_output=True, text=True).stdout.strip()
             for mutant in survivors]
    return killed, len(survivors), diffs


def score(killed, survived):
    total = killed + survived
    return 100.0 if total == 0 else 100.0 * killed / total


def report(results, floor=FLOOR):
    """(problemas, texto en Markdown) a partir de {módulo: (muertos, sobrevivientes, diffs)}."""
    lines = ['# Mutación del backend (mutmut)', '', '| Módulo | Muertos | Sobreviven | Puntaje |', '| :--- | ---: | ---: | ---: |']
    problems = []
    for module, (killed, survived, _) in results.items():
        value = score(killed, survived)
        lines.append(f'| `{module}` | {killed} | {survived} | {value:.1f} % |')
        if value < floor:
            problems.append(f'{module}: {value:.1f} % de mutantes muertos, bajo el piso de {floor:.0f} %.')
    for module, (_, _, diffs) in results.items():
        if diffs:
            lines += ['', f'## Sobreviven en `{module}`', '']
            lines += [f'```diff\n{diff}\n```' for diff in diffs]
    return problems, '\n'.join(lines) + '\n'


def main(argv=None):
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    parser = argparse.ArgumentParser(description='Pruebas de mutación del backend (mutmut).')
    parser.add_argument('--copia-desechable', action='store_true',
                        help='confirma que este código es una copia: mutmut escribe los mutantes en los archivos')
    parser.add_argument('--modulo', action='append', choices=sorted(MODULES), help='solo este módulo (se repite)')
    parser.add_argument('--informe', help='escribe el informe en Markdown en este archivo')
    parser.add_argument('--floor', type=float, default=FLOOR)
    args = parser.parse_args(argv)
    if not args.copia_desechable and os.environ.get('CI') != 'true':
        parser.error('mutmut modifica los archivos: córrelo en una copia desechable y confírmalo con --copia-desechable.')
    results = {module: run_module(module, MODULES[module]) for module in (args.modulo or MODULES)}
    problems, text = report(results, floor=args.floor)
    print(text)
    if args.informe:
        Path(args.informe).write_text(text, encoding='utf-8')
    if problems:
        print('Bajo el piso de mutación:\n- ' + '\n- '.join(problems))
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
