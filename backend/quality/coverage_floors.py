"""
Pisos de cobertura por módulo (anexos/plan-pruebas-automatizadas.md, sección 9, fase P6).

El piso global está en .coveragerc (fail_under). Este script exige además que cada módulo crítico (el
aislamiento entre corredoras, los permisos, el historial, el cifrado, las reglas del plan y la suscripción, el
RUT, los contratos y cuotas, y los documentos y avisos) tenga al menos FLOOR % de cobertura de líneas y ramas, para que el promedio global no tape un módulo
crítico mal probado. Lee el JSON de coverage.py (solo biblioteca estándar):

    python -m coverage run manage.py test --noinput
    python -m coverage json -o coverage.json
    python quality/coverage_floors.py coverage.json
"""
import argparse
import json
import sys

FLOOR = 95.0
CRITICAL = (
    'organizations/scoping.py',
    'organizations/rls.py',
    'organizations/files.py',
    'organizations/history_guard.py',
    'organizations/plans.py',
    'organizations/subscriptions.py',
    'accounts/permissions.py',
    'core/utils.py',
    'core/encryption.py',
    'properties/views.py',
    'properties/dashboard.py',
    'properties/installments.py',
    'properties/late_fees.py',
    'documents/services.py',
    'notices/services.py',
)


def check(report, floor=FLOOR, modules=CRITICAL):
    """(problemas, líneas del informe): un problema por módulo bajo el piso o ausente del informe."""
    files = {name.replace('\\', '/'): data for name, data in report.get('files', {}).items()}
    problems, lines = [], []
    for module in modules:
        data = files.get(module)
        if data is None:
            problems.append(f'{module}: no está en el informe de cobertura (¿se movió o quedó fuera de source?).')
            continue
        percent = data['summary']['percent_covered']
        lines.append(f'{module:<36} {percent:5.1f} %')
        if percent < floor:
            problems.append(f'{module}: {percent:.1f} % de cobertura, bajo el piso de {floor:.0f} %.')
    return problems, lines


def main(argv=None):
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')  # la consola de Windows no es UTF-8
    parser = argparse.ArgumentParser(description=__doc__.strip().splitlines()[0])
    parser.add_argument('report', help='JSON de `coverage json`')
    parser.add_argument('--floor', type=float, default=FLOOR)
    args = parser.parse_args(argv)
    with open(args.report, encoding='utf-8') as handle:
        problems, lines = check(json.load(handle), floor=args.floor)
    print('\n'.join(lines))
    if problems:
        print('\nBajo el piso de cobertura por módulo:\n- ' + '\n- '.join(problems))
        return 1
    print(f'\nTodos los módulos críticos tienen al menos {args.floor:.0f} %.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
