"""
Regresión de rendimiento (anexos/plan-pruebas-automatizadas.md, sección 7.6): revisa el JSON de
`perf/load_test.py --json` contra los requisitos y contra la última medición guardada.

    python perf/check_regression.py resultados.json [--baseline base.json] [--save-baseline base.json]

Falla (código 1) si:
- RNF03: el percentil 95 de la carga (TOTAL) llega a 500 ms;
- RNF04: el percentil 95 de la estimación de riesgo sin carga llega a 250 ms;
- hay errores en la carga (más del 1 % de las peticiones);
- con una medición anterior, el p95 total o el de riesgo empeora más de un 30 % (con 20 ms de holgura: a
  esas latencias, unos milisegundos de ruido son más del 30 %).

Con `--save-baseline`, si pasa, guarda esta medición como la siguiente referencia. Solo biblioteca estándar.
"""
import argparse
import json
import sys

RNF03_P95_MS = 500
RNF04_P95_MS = 250
MAX_ERROR_RATE = 0.01
MAX_SLOWDOWN = 1.30
NOISE_MS = 20
PREDICT = 'POST api/scoring/predict/'


def key_metrics(results):
    return {
        'carga p95 (TOTAL)': results['load']['TOTAL']['p95'],
        'riesgo p95 sin carga': results['latency'][PREDICT]['p95'],
    }


def check(results, baseline=None):
    """Lista de problemas (vacía si pasa) y las filas de la comparación."""
    problems = []
    metrics = key_metrics(results)
    total = results['load']['TOTAL']
    if metrics['carga p95 (TOTAL)'] >= RNF03_P95_MS:
        problems.append(f"RNF03: p95 de la carga {metrics['carga p95 (TOTAL)']} ms (tope {RNF03_P95_MS} ms)")
    if metrics['riesgo p95 sin carga'] >= RNF04_P95_MS:
        problems.append(f"RNF04: p95 del riesgo {metrics['riesgo p95 sin carga']} ms (tope {RNF04_P95_MS} ms)")
    error_rate = total['errors'] / total['n'] if total['n'] else 1.0
    if error_rate > MAX_ERROR_RATE:
        problems.append(f"errores en la carga: {total['errors']} de {total['n']} ({error_rate:.1%})")

    rows = []
    previous = key_metrics(baseline) if baseline else {}
    for name, value in metrics.items():
        before = previous.get(name)
        rows.append((name, before, value))
        if before is not None and value > before * MAX_SLOWDOWN + NOISE_MS:
            problems.append(f'{name}: {value} ms, antes {before} ms (más de un 30 % peor)')
    return problems, rows


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('results')
    parser.add_argument('--baseline', help='Medición anterior (JSON de load_test.py); si no existe, se omite.')
    parser.add_argument('--save-baseline', help='Si pasa, guarda esta medición aquí.')
    args = parser.parse_args(argv)

    with open(args.results, encoding='utf-8') as fh:
        results = json.load(fh)
    baseline = None
    if args.baseline:
        try:
            with open(args.baseline, encoding='utf-8') as fh:
                baseline = json.load(fh)
        except FileNotFoundError:
            print(f'Sin medición anterior en {args.baseline}: solo se revisan los requisitos.')

    problems, rows = check(results, baseline)
    print(f"{'métrica':<24}{'antes':>10}{'ahora':>10}")
    for name, before, value in rows:
        print(f"{name:<24}{before if before is not None else '—':>10}{value:>10}")
    total = results['load']['TOTAL']
    print(f"peticiones {total['n']}, errores {total['errors']}, {total.get('throughput_rps', '?')} por segundo")
    for problem in problems:
        print(f'FALLA  {problem}')
    if problems:
        return 1
    if args.save_baseline:
        with open(args.save_baseline, 'w', encoding='utf-8') as fh:
            json.dump(results, fh, ensure_ascii=False, indent=2)
        print(f'Medición guardada como referencia en {args.save_baseline}.')
    print('Rendimiento dentro de los requisitos.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
