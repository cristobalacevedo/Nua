"""
Prueba de carga y de latencia de la API (RNF03 y RNF04). Solo usa la biblioteca estándar y `requests`
(ya está en la imagen del backend), así se corre sin instalar nada:

    docker run --rm --network nua-prod_nua_prod_network -v "<carpeta perf>:/perf" --entrypoint python \
        nua-prod-backend /perf/load_test.py --base http://frontend --host localhost \
        --email admin@nua.cl --password <clave> --users 50 --duration 60

Escenarios:

1. Latencia de la estimación de riesgo sin carga: `--latency-samples` peticiones seguidas a
   POST api/scoring/predict/ desde un solo usuario (RNF04: < 250 ms).
2. Carga: `--users` usuarios virtuales durante `--duration` segundos. Cada uno ingresa una vez y luego
   repite, con `--think` segundos de pausa entre peticiones, el recorrido de un corredor: Resumen,
   contratos, cuotas del mes, propiedades, su resumen, arrendatarios y una estimación de riesgo
   (RNF03: percentil 95 < 500 ms).

Imprime una tabla por endpoint (n, errores, p50, p95, p99, máximo) y la escribe en JSON si se pasa
`--json`. Las peticiones pasan por nginx, igual que en producción.
"""
import argparse
import json
import random
import statistics
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date

import requests

PREDICT_PAYLOAD = {
    'tipo_propiedad': 'Departamento', 'monto_arriendo_clp': 450000, 'sueldo_liquido_clp': 1500000,
    'duracion_meses': 12, 'edad_arrendatario': 35, 'antiguedad_laboral_meses': 24,
    'morosidad_previa_dicom': 0, 'atrasos_ultimos_6m': 0, 'dias_atraso_promedio': 0.0,
}


def percentile(values, p):
    """Percentil por el método del rango más cercano (el valor observado que deja p % por debajo)."""
    if not values:
        return None
    ordered = sorted(values)
    rank = max(1, int(round(p / 100 * len(ordered) + 0.5)))
    return ordered[min(rank, len(ordered)) - 1]


class Client:
    def __init__(self, base, host, timeout):
        self.base = base.rstrip('/') + '/'
        self.session = requests.Session()
        self.session.headers['Host'] = host
        self.timeout = timeout

    def login(self, email, password):
        response = self.session.post(self.base + 'api/auth/login/', json={'email': email, 'password': password},
                                     timeout=self.timeout)
        response.raise_for_status()
        self.session.headers['Authorization'] = f"Bearer {response.json()['access']}"

    def call(self, method, path, **kwargs):
        start = time.perf_counter()
        try:
            response = self.session.request(method, self.base + path, timeout=self.timeout, **kwargs)
            ok = response.status_code < 400
        except requests.RequestException:
            ok = False
        return (time.perf_counter() - start) * 1000, ok


class Recorder:
    def __init__(self):
        self.lock = threading.Lock()
        self.samples = {}

    def add(self, name, ms, ok):
        with self.lock:
            entry = self.samples.setdefault(name, {'ms': [], 'errors': 0})
            entry['ms'].append(ms)
            if not ok:
                entry['errors'] += 1

    def summary(self):
        rows = {}
        all_ms, all_errors = [], 0
        for name, entry in sorted(self.samples.items()):
            rows[name] = summarize(entry['ms'], entry['errors'])
            all_ms += entry['ms']
            all_errors += entry['errors']
        rows['TOTAL'] = summarize(all_ms, all_errors)
        return rows


def summarize(ms, errors):
    return {
        'n': len(ms), 'errors': errors,
        'p50': round(percentile(ms, 50), 1), 'p95': round(percentile(ms, 95), 1),
        'p99': round(percentile(ms, 99), 1), 'max': round(max(ms), 1), 'mean': round(statistics.fmean(ms), 1),
    }


def print_table(title, rows):
    print(f"\n{title}")
    print(f"{'endpoint':<34}{'n':>7}{'err':>6}{'p50':>9}{'p95':>9}{'p99':>9}{'max':>9}")
    for name, r in rows.items():
        print(f"{name:<34}{r['n']:>7}{r['errors']:>6}{r['p50']:>9}{r['p95']:>9}{r['p99']:>9}{r['max']:>9}")


def scoring_payload(client):
    """Sin comuna ni región: el serializer usa la comuna por defecto, que el modelo siempre conoce."""
    return dict(PREDICT_PAYLOAD)


def latency_scenario(args):
    client = Client(args.base, args.host, args.timeout)
    client.login(args.email, args.password)
    payload = scoring_payload(client)
    recorder = Recorder()
    for _ in range(5):  # calentamiento: no se mide
        client.call('POST', 'api/scoring/predict/', json=payload)
    for _ in range(args.latency_samples):
        ms, ok = client.call('POST', 'api/scoring/predict/', json=payload)
        recorder.add('POST api/scoring/predict/', ms, ok)
    return recorder.summary()


def load_scenario(args):
    month = date.today().strftime('%Y-%m')
    probe = Client(args.base, args.host, args.timeout)
    probe.login(args.email, args.password)
    payload = scoring_payload(probe)
    journey = [
        ('GET api/dashboard-stats/', 'GET', 'api/dashboard-stats/', {}),
        ('GET api/rentals/', 'GET', 'api/rentals/', {}),
        ('GET api/payments/?month=', 'GET', f'api/payments/?month={month}', {}),
        ('GET api/properties/', 'GET', 'api/properties/', {}),
        ('GET api/properties/summary/', 'GET', 'api/properties/summary/', {}),
        ('GET api/tenants/', 'GET', 'api/tenants/', {}),
        ('POST api/scoring/predict/', 'POST', 'api/scoring/predict/', {'json': payload}),
    ]
    recorder = Recorder()
    deadline = time.monotonic() + args.duration

    def virtual_user(index):
        client = Client(args.base, args.host, args.timeout)
        # Con --ramp-up los ingresos se reparten en ese tiempo: 50 ingresos a la vez (cada uno calcula el
        # hash de la contraseña) ocupan los workers de Gunicorn y elevan la cola de latencias del inicio.
        time.sleep(index * args.ramp_up / max(args.users, 1))
        client.login(args.email, args.password)
        step = index % len(journey)  # cada usuario parte en un punto distinto del recorrido
        time.sleep(random.uniform(0, args.think))
        while time.monotonic() < deadline:
            name, method, path, kwargs = journey[step]
            ms, ok = client.call(method, path, **kwargs)
            recorder.add(name, ms, ok)
            step = (step + 1) % len(journey)
            time.sleep(args.think)

    start = time.monotonic()
    with ThreadPoolExecutor(max_workers=args.users) as pool:
        list(pool.map(virtual_user, range(args.users)))
    elapsed = time.monotonic() - start
    rows = recorder.summary()
    rows['TOTAL']['throughput_rps'] = round(rows['TOTAL']['n'] / elapsed, 1)
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--base', required=True)
    parser.add_argument('--host', default='localhost')
    parser.add_argument('--email', required=True)
    parser.add_argument('--password', required=True)
    parser.add_argument('--users', type=int, default=50)
    parser.add_argument('--duration', type=int, default=60)
    parser.add_argument('--think', type=float, default=1.0)
    parser.add_argument('--ramp-up', type=float, default=0.0)
    parser.add_argument('--latency-samples', type=int, default=200)
    parser.add_argument('--timeout', type=float, default=30)
    parser.add_argument('--json')
    args = parser.parse_args()

    results = {'started_at': time.strftime('%Y-%m-%d %H:%M:%S'), 'users': args.users,
               'duration_s': args.duration, 'think_s': args.think, 'ramp_up_s': args.ramp_up}
    results['latency'] = latency_scenario(args)
    print_table(f"Latencia sin carga ({args.latency_samples} peticiones seguidas, ms)", results['latency'])
    results['load'] = load_scenario(args)
    print_table(f"Carga: {args.users} usuarios, {args.duration} s, pausa {args.think} s (ms)", results['load'])
    print(f"\nRendimiento total: {results['load']['TOTAL']['throughput_rps']} peticiones/s")
    if args.json:
        with open(args.json, 'w', encoding='utf-8') as fh:
            json.dump(results, fh, ensure_ascii=False, indent=2)


if __name__ == '__main__':
    main()
