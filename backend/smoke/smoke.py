#!/usr/bin/env python3
"""
Humo de API e infraestructura (anexos/plan-pruebas-automatizadas.md, sección 6.1).

Revisa en pocos segundos que un despliegue vive: servicios, ingreso, lecturas principales, el modelo de
riesgo, las cabeceras de nginx, lo que debe estar apagado y, si se indica cómo, `manage.py check --deploy`
y las migraciones. Solo usa la biblioteca estándar: corre en el runner del CI, en un contenedor o en tu
equipo sin instalar nada. Solo lee: lo único que escribe es el ingreso (`last_login`).

    SMOKE_BASE_URL=http://localhost:8088 SMOKE_PASSWORD=… python backend/smoke/smoke.py

Variables:
    SMOKE_BASE_URL     origen de la app detrás de nginx (por defecto http://localhost)
    SMOKE_EMAIL        cuenta de humo (por defecto humo@nua.cl, la de manage.py seed_smoke)
    SMOKE_PASSWORD     su clave (obligatoria)
    SMOKE_CONSOLE_URL  origen de la consola (opcional; la consola queda fuera del alcance académico)
    SMOKE_MANAGE       cómo correr manage.py en el backend (opcional), p. ej.
                       "docker compose -p nua-smoke -f docker-compose.prod.yml exec -T backend python manage.py"
    SMOKE_MAX_DASHBOARD_MS  tope del Resumen (por defecto 1000)

Sale con 1 si un chequeo falla. Un defecto conocido (DEF-xx) que sigue presente se informa como "xfail" y
no falla; si se arregló sin quitar la marca ("xpass"), sí falla, para que la marca se quite.
"""
import json
import os
import re
import shlex
import subprocess
import sys
import time
from dataclasses import dataclass, field
from datetime import date
from urllib import error as urlerror
from urllib import request as urlrequest
from urllib.parse import urlsplit, urlunsplit

TIMEOUT = 30

# Cabeceras de seguridad (frontend/nginx/snippets/seguridad-*.conf). None: basta con que esté.
SECURITY_HEADERS = {
    'x-content-type-options': 'nosniff',
    'referrer-policy': None,
    'permissions-policy': None,
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-embedder-policy': 'require-corp',
    'cross-origin-resource-policy': 'same-origin',
}
# Directivas de la CSP que deben ser exactamente estas (sin scripts, estilos ni eval en línea).
CSP_EXACT = {
    'script-src': ["'self'"],
    'style-src': ["'self'"],
    'object-src': ["'none'"],
    'frame-ancestors': ["'none'"],
}


# --- HTTP --------------------------------------------------------------------------------------------

@dataclass
class Response:
    status: int
    headers: dict
    body: bytes
    elapsed_ms: float

    @property
    def text(self):
        return self.body.decode('utf-8', 'replace')

    def json(self):
        return json.loads(self.body)

    def header(self, name):
        return self.headers.get(name.lower())


class _NoRedirect(urlrequest.HTTPRedirectHandler):
    """Un 302 a /admin/login/ es que el admin está prendido: se informa tal cual, sin seguirlo."""

    def redirect_request(self, *args, **kwargs):
        return None


_opener = urlrequest.build_opener(_NoRedirect)


def _target(url):
    """`consola.localhost` no siempre resuelve fuera del navegador: se conecta a 127.0.0.1 con su Host."""
    parts = urlsplit(url)
    if parts.hostname and parts.hostname.endswith('.localhost'):
        netloc = '127.0.0.1' + (f':{parts.port}' if parts.port else '')
        return urlunsplit(parts._replace(netloc=netloc)), parts.netloc
    return url, None


def http(method, url, body=None, headers=None):
    url, host = _target(url)
    data = json.dumps(body).encode() if body is not None else None
    req = urlrequest.Request(url, data=data, method=method)
    if data is not None:
        req.add_header('Content-Type', 'application/json')
    if host:
        req.add_header('Host', host)
    for name, value in (headers or {}).items():
        req.add_header(name, value)
    started = time.perf_counter()
    try:
        with _opener.open(req, timeout=TIMEOUT) as res:
            status, raw_headers, content = res.status, res.headers, res.read()
    except urlerror.HTTPError as res:
        status, raw_headers, content = res.code, res.headers, res.read()
    elapsed = (time.perf_counter() - started) * 1000
    return Response(status, {k.lower(): v for k, v in raw_headers.items()}, content, elapsed)


# --- Resultados --------------------------------------------------------------------------------------

class CheckFailed(Exception):
    pass


class KnownDefect(Exception):
    """El defecto sigue presente: el chequeo queda como xfail."""


class Skip(Exception):
    pass


@dataclass
class Report:
    results: list = field(default_factory=list)

    def run(self, name, check, known_defect=None):
        try:
            detail = check()
        except Skip as reason:
            self._add('omitido', name, str(reason))
        except KnownDefect as reason:
            self._add('xfail', name, f'{known_defect}: {reason}')
        except CheckFailed as reason:
            self._add('FALLA', name, str(reason))
        except (OSError, ValueError) as reason:  # conexión rechazada, timeout, JSON inválido
            self._add('FALLA', name, f'{type(reason).__name__}: {reason}')
        else:
            if known_defect:
                self._add('XPASS', name, f'{known_defect} ya no se reproduce: quita la marca de defecto conocido')
            else:
                self._add('ok', name, detail or '')

    def _add(self, outcome, name, detail):
        self.results.append((outcome, name, detail))
        print(f'{outcome:>8}  {name}' + (f' — {detail}' if detail else ''), flush=True)

    @property
    def failed(self):
        return [r for r in self.results if r[0] in ('FALLA', 'XPASS')]


def expect(condition, message):
    if not condition:
        raise CheckFailed(message)


def expect_status(response, *statuses):
    expect(response.status in statuses,
           f'esperaba {" o ".join(map(str, statuses))} y respondió {response.status}: {response.text[:200]}')


def security_headers(response):
    """Las cabeceras de nginx están en esta respuesta (una location con add_header propio no las hereda)."""
    problems = []
    for name, expected in SECURITY_HEADERS.items():
        value = response.header(name)
        if value is None:
            problems.append(f'falta {name}')
        elif expected is not None and value != expected:
            problems.append(f'{name}: {value}')
    csp = response.header('content-security-policy')
    if csp is None:
        problems.append('falta content-security-policy')
    else:
        directives = {}
        for part in csp.split(';'):
            tokens = part.split()
            if tokens:
                directives[tokens[0]] = tokens[1:]
        for name, expected in CSP_EXACT.items():
            if directives.get(name) != expected:
                problems.append(f'CSP {name}: {" ".join(directives.get(name, [])) or "(falta)"}')
        if "'unsafe-inline'" in csp or "'unsafe-eval'" in csp:
            problems.append('CSP con unsafe-inline o unsafe-eval')
    expect(not problems, '; '.join(problems))


# --- Chequeos de la app ------------------------------------------------------------------------------

class AppSmoke:
    def __init__(self, base, email, password, max_dashboard_ms):
        self.base = base.rstrip('/')
        self.email = email
        self.password = password
        self.max_dashboard_ms = max_dashboard_ms
        self.token = None
        self.index = None
        # "Hoy" en la zona de la cuenta, como lo entrega /api/uf/; hasta entonces, el del equipo.
        self.today = date.today().isoformat()

    def get(self, path, auth=True, **kwargs):
        headers = {'Authorization': f'Bearer {self.token}'} if auth and self.token else {}
        return http('GET', self.base + path, headers=headers, **kwargs)

    def api(self, path):
        if not self.token:
            raise Skip('sin sesión (falló el ingreso)')
        response = self.get(path)
        expect_status(response, 200)
        return response

    def checks(self):
        return [
            ('API: /api/health/', self.health),
            ('API: ingreso con la cuenta de humo', self.login),
            ('API: /api/users/me/ con la corredora', self.me),
            ('API: UF del día', self.uf),
            (f'API: Resumen en menos de {self.max_dashboard_ms} ms', self.dashboard),
            ('API: modelo de riesgo (opciones y un cálculo)', self.scoring),
            ('API: listas de propiedades, arriendos y pagos del mes', self.lists),
            ('nginx: index.html con sus cabeceras y sin caché', self.index_page),
            ('nginx: enlace directo a /dashboard/arriendos', self.deep_link),
            ('nginx: recurso con hash, caché larga y cabeceras', self.asset),
            ('nginx: cabeceras también en la API', self.api_headers),
            ('Apagados: /admin/, /api/docs/ y /api/schema/ dan 404', self.disabled),
            ('Apagados: /api/backoffice/ desde la app da 404', self.no_backoffice),
        ]

    def health(self):
        response = self.get('/api/health/', auth=False)
        expect_status(response, 200)
        expect(response.json().get('status') == 'ok', f'cuerpo inesperado: {response.text[:200]}')
        return f'{response.elapsed_ms:.0f} ms'

    def login(self):
        expect(self.password, 'falta SMOKE_PASSWORD')
        response = http('POST', self.base + '/api/auth/login/', {'email': self.email, 'password': self.password})
        expect_status(response, 200)
        self.token = response.json().get('access')
        expect(self.token, 'la respuesta no trae el token')
        return self.email

    def me(self):
        data = self.api('/api/users/me/').json()
        organization = data.get('organization') or {}
        expect(organization.get('display_name'), 'la cuenta no tiene corredora')
        expect(organization.get('access'), 'falta organization.access')
        return f"{organization['display_name']} ({organization['access']})"

    def uf(self):
        data = self.api('/api/uf/').json()
        self.today = data.get('date') or self.today
        expect(data.get('value') is not None, 'sin valor: ninguna fuente respondió y no hay uno guardado')
        if data.get('stale'):
            return f"respaldo del {data.get('value_date')}: {data['value']}"
        return str(data['value'])

    def dashboard(self):
        # El mejor de dos: el primero puede pagar un worker recién levantado.
        times = [self.api('/api/dashboard-stats/').elapsed_ms for _ in range(2)]
        best = min(times)
        expect(best < self.max_dashboard_ms, f'{best:.0f} ms (intentos: {", ".join(f"{t:.0f}" for t in times)})')
        return f'{best:.0f} ms'

    def scoring(self):
        if not self.token:
            raise Skip('sin sesión (falló el ingreso)')
        options = self.api('/api/scoring/options/').json()
        expect(options.get('regiones'), 'opciones sin regiones')
        response = http('POST', self.base + '/api/scoring/predict/', {},
                        headers={'Authorization': f'Bearer {self.token}'})
        expect_status(response, 200)
        result = response.json()
        expect(result.get('risk_level'), f'sin nivel de riesgo: {response.text[:200]}')
        return f"{result['risk_level']} ({result.get('delinquency_percentage')} %)"

    def lists(self):
        month = self.today[:7]
        counts = []
        for path in ('/api/properties/', '/api/rentals/', f'/api/payments/?month={month}'):
            data = self.api(path).json()
            expect('results' in data, f'{path} sin paginación: {str(data)[:200]}')
            counts.append(str(data.get('count')))
        return ' · '.join(counts)

    def index_page(self):
        response = self.get('/', auth=False)
        expect_status(response, 200)
        expect('<div id="root">' in response.text, 'no es el index.html de la app')
        expect(response.header('cache-control') == 'no-cache', f"cache-control: {response.header('cache-control')}")
        security_headers(response)
        self.index = response.text

    def deep_link(self):
        response = self.get('/dashboard/arriendos', auth=False)
        expect_status(response, 200)
        expect('<div id="root">' in response.text, 'no devolvió el index.html (la SPA no resuelve la ruta)')
        security_headers(response)

    def asset(self):
        if self.index is None:
            raise Skip('sin index.html')
        found = re.search(r'(?:src|href)="(/assets/[^"]+\.js)"', self.index)
        expect(found, 'el index.html no enlaza un script en /assets/')
        response = self.get(found.group(1), auth=False)
        expect_status(response, 200)
        cache = response.header('cache-control') or ''
        expect('max-age=31536000' in cache and 'immutable' in cache, f'cache-control: {cache}')
        security_headers(response)
        return found.group(1)

    def api_headers(self):
        response = self.get('/api/health/', auth=False)
        expect_status(response, 200)
        for name in ('x-content-type-options', 'cross-origin-resource-policy'):
            expect(response.header(name), f'falta {name}')
        expect(response.header('server') in (None, 'nginx'), f"server: {response.header('server')} (¿server_tokens?)")

    def disabled(self):
        for path in ('/admin/', '/api/docs/', '/api/schema/'):
            expect_status(self.get(path, auth=False), 404)

    def no_backoffice(self):
        expect_status(self.get('/api/backoffice/auth/login/', auth=False), 404)

    def media_requires_session(self):
        """DEF-19: las fotos y boletas se servían a quien tuviera la URL. Solo con sesión."""
        images = self.api('/api/property-images/').json()
        images = images['results'] if isinstance(images, dict) else images
        if not images:
            raise Skip('la cuenta no tiene fotos (seed_smoke deja una)')
        url = images[0]['image']
        path = urlsplit(url).path
        expect_status(self.get(path, auth=False), 401, 403)
        response = self.get(path)
        expect_status(response, 200)
        expect((response.header('content-type') or '').startswith('image/'), 'la foto con sesión no es una imagen')
        # La ubicación interna de nginx no se puede pedir desde afuera.
        expect_status(self.get(path.replace('/media/', '/_media/', 1), auth=False), 404)


# --- Chequeos de la consola (fuera del alcance académico) ------------------------------------------

class ConsoleSmoke:
    def __init__(self, base):
        self.base = base.rstrip('/')

    def get(self, path):
        return http('GET', self.base + path)

    def checks(self):
        return [
            ('Consola: index.html con sus cabeceras', self.index_page),
            ('Consola: /api/backoffice/ llega al backend', self.backoffice),
            ('Consola: el resto de la API, /media/, /static/ y /admin/ dan 404', self.closed),
        ]

    def index_page(self):
        response = self.get('/')
        expect_status(response, 200)
        expect('<div id="root">' in response.text, 'no es el index.html de la consola')
        security_headers(response)
        expect(response.header('referrer-policy') == 'no-referrer', f"referrer-policy: {response.header('referrer-policy')}")
        expect('noindex' in (response.header('x-robots-tag') or ''), 'falta x-robots-tag noindex')

    def backoffice(self):
        # Un GET al ingreso: 405 prueba que la ruta existe sin intentar ingresar (cuenta para el límite de 5 por minuto).
        expect_status(self.get('/api/backoffice/auth/login/'), 405)

    def closed(self):
        for path in ('/api/health/', '/api/properties/', '/media/x.png', '/static/x.css', '/admin/'):
            response = self.get(path)
            expect(response.status == 404, f'{path}: {response.status}')


# --- manage.py ---------------------------------------------------------------------------------------

class ManageSmoke:
    def __init__(self, prefix):
        self.prefix = shlex.split(prefix)

    def manage(self, *args):
        return subprocess.run([*self.prefix, *args], capture_output=True, text=True, timeout=180)

    def checks(self):
        return [
            ('manage.py check --deploy sin errores ni SECRET_KEY débil', self.check_deploy),
            ('manage.py migrate --check: sin migraciones pendientes', self.migrations),
        ]

    def check_deploy(self):
        result = self.manage('check', '--deploy')
        output = result.stdout + result.stderr
        expect(result.returncode == 0, output[-1500:])
        # Las advertencias de TLS (W004, W008, W012, W016) se esperan: el TLS lo pone el balanceador.
        expect('security.W009' not in output, 'SECRET_KEY débil (security.W009)')
        warnings = sorted(set(re.findall(r'\((security\.W\d+)\)', output)))
        return 'advertencias: ' + ', '.join(warnings) if warnings else ''

    def migrations(self):
        result = self.manage('migrate', '--check')
        expect(result.returncode == 0, (result.stdout + result.stderr)[-1500:] or 'hay migraciones sin aplicar')


# --- Principal ---------------------------------------------------------------------------------------

def main():
    env = os.environ
    base = env.get('SMOKE_BASE_URL', 'http://localhost')
    app = AppSmoke(base, env.get('SMOKE_EMAIL', 'humo@nua.cl'), env.get('SMOKE_PASSWORD', ''),
                   int(env.get('SMOKE_MAX_DASHBOARD_MS', '1000')))
    report = Report()
    print(f'Humo contra {base}', flush=True)
    started = time.perf_counter()

    for name, check in app.checks():
        report.run(name, check)
    report.run('DEF-19: /media/ solo con sesión', app.media_requires_session)

    if env.get('SMOKE_CONSOLE_URL'):
        for name, check in ConsoleSmoke(env['SMOKE_CONSOLE_URL']).checks():
            report.run(name, check)
    if env.get('SMOKE_MANAGE'):
        for name, check in ManageSmoke(env['SMOKE_MANAGE']).checks():
            report.run(name, check)

    elapsed = time.perf_counter() - started
    counts = {}
    for outcome, _, _ in report.results:
        counts[outcome] = counts.get(outcome, 0) + 1
    summary = ', '.join(f'{n} {outcome}' for outcome, n in sorted(counts.items()))
    print(f'\n{summary} en {elapsed:.1f} s', flush=True)
    return 1 if report.failed else 0


if __name__ == '__main__':
    sys.exit(main())
