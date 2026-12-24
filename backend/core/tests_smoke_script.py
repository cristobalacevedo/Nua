"""
`smoke/smoke.py`, el humo de API e infraestructura (anexos/plan-pruebas-automatizadas.md, sección 6.1).

El humo corre contra un despliegue, así que nadie lo ve fallar hasta el CI o el día del despliegue. Estas
pruebas lo mantienen al día: los chequeos de la API corren contra el servidor de pruebas de Django con la
corredora de `seed_smoke` (si la API cambia la forma de una respuesta, fallan aquí), y la lógica propia del
script (cabeceras, xfail y xpass, `*.localhost`) se prueba sin red.
"""
import contextlib
import importlib.util
import io
import shutil
import tempfile
from pathlib import Path
from unittest import mock

from django.core.management import call_command
from django.test import LiveServerTestCase, SimpleTestCase, override_settings, tag

from core.models import Bank, BankAccountType, Region, Town
from properties.models import PropertyType

SCRIPT = Path(__file__).resolve().parent.parent / 'smoke' / 'smoke.py'
PASSWORD = 'Humo-de-prueba-2026'


def load_smoke():
    spec = importlib.util.spec_from_file_location('nua_smoke', SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


smoke = load_smoke()

GOOD_HEADERS = {
    'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; "
                               "object-src 'none'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=()',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-embedder-policy': 'require-corp',
    'cross-origin-resource-policy': 'same-origin',
}


def response(headers=None, status=200, body=b''):
    return smoke.Response(status, headers if headers is not None else dict(GOOD_HEADERS), body, 1.0)


def quiet_report():
    report = smoke.Report()
    report._add = lambda outcome, name, detail: report.results.append((outcome, name, detail))
    return report


@tag('unit')
class SmokeScriptLogicTests(SimpleTestCase):
    def test_security_headers_accept_the_nginx_set(self):
        smoke.security_headers(response())

    def test_security_headers_reject_inline_scripts_and_missing_headers(self):
        cases = {
            'script-src': {'content-security-policy': GOOD_HEADERS['content-security-policy'].replace(
                "script-src 'self'", "script-src 'self' 'unsafe-inline'")},
            'falta x-content-type-options': {'x-content-type-options': None},
            'cross-origin-embedder-policy': {'cross-origin-embedder-policy': 'unsafe-none'},
            'frame-ancestors': {'content-security-policy': "script-src 'self'; style-src 'self'; object-src 'none'"},
            'falta content-security-policy': {'content-security-policy': None},
        }
        for expected, change in cases.items():
            headers = {k: v for k, v in {**GOOD_HEADERS, **change}.items() if v is not None}
            with self.subTest(expected), self.assertRaisesMessage(smoke.CheckFailed, expected):
                smoke.security_headers(response(headers))

    def test_report_outcomes(self):
        def passes():
            return 'bien'

        def fails():
            raise smoke.CheckFailed('mal')

        def defect():
            raise smoke.KnownDefect('sigue')

        def skipped():
            raise smoke.Skip('sin datos')

        def unreachable():
            raise ConnectionRefusedError('rechazada')

        report = quiet_report()
        report.run('pasa', passes)
        report.run('falla', fails)
        report.run('defecto vigente', defect, known_defect='DEF-99')
        report.run('defecto arreglado', passes, known_defect='DEF-99')
        report.run('omitido', skipped)
        report.run('sin conexión', unreachable)
        outcomes = {name: outcome for outcome, name, _ in report.results}
        self.assertEqual(outcomes, {'pasa': 'ok', 'falla': 'FALLA', 'defecto vigente': 'xfail',
                                    'defecto arreglado': 'XPASS', 'omitido': 'omitido', 'sin conexión': 'FALLA'})
        # Un defecto conocido no falla; uno arreglado sin quitar la marca, sí.
        self.assertEqual({name for _, name, _ in report.failed}, {'falla', 'defecto arreglado', 'sin conexión'})

    def test_localhost_subdomains_go_to_the_loopback_with_their_host(self):
        self.assertEqual(smoke._target('http://consola.localhost:8088/api/x/'),
                         ('http://127.0.0.1:8088/api/x/', 'consola.localhost:8088'))
        self.assertEqual(smoke._target('http://localhost:8088/'), ('http://localhost:8088/', None))
        self.assertEqual(smoke._target('https://nua.cl/'), ('https://nua.cl/', None))

    def test_media_check_needs_a_session_and_an_image(self):
        app = smoke.AppSmoke('http://nua.test', 'humo@nua.cl', 'x', 1000)
        app.token = 'token'
        images = response(body=b'{"results": [{"image": "http://nua.test/media/properties/a.png"}]}')
        with mock.patch.object(smoke, 'http', side_effect=[images, response(status=200)]):
            with self.assertRaises(smoke.CheckFailed):  # sin sesión no se entrega
                app.media_requires_session()
        photo = response(status=200, headers={'content-type': 'image/png'})
        with mock.patch.object(smoke, 'http', side_effect=[images, response(status=401), photo, response(status=404)]):
            app.media_requires_session()

    def test_manage_checks_fail_on_a_weak_secret_key(self):
        manage = smoke.ManageSmoke('python manage.py')
        weak = mock.Mock(returncode=0, stdout='?: (security.W009) Your SECRET_KEY…', stderr='')
        with mock.patch.object(smoke.subprocess, 'run', return_value=weak):
            with self.assertRaisesMessage(smoke.CheckFailed, 'SECRET_KEY'):
                manage.check_deploy()
        tls_only = mock.Mock(returncode=0, stdout='(security.W004) …\n(security.W008) …', stderr='')
        with mock.patch.object(smoke.subprocess, 'run', return_value=tls_only):
            self.assertEqual(manage.check_deploy(), 'advertencias: security.W004, security.W008')


@tag('integration', 'smoke', 'RF01', 'RF04', 'RF05', 'RF06', 'RF07', 'RF09', 'RF13', 'RNF02', 'RNF03')
class SmokeScriptAgainstTheApiTests(LiveServerTestCase):
    """Los chequeos "API:" del humo, contra la API real con la corredora de `seed_smoke`."""

    def setUp(self):
        region = Region.objects.create(name='Región Metropolitana de Santiago')
        Town.objects.create(name='Providencia', region=region)
        Bank.objects.create(name='Banco de prueba')
        BankAccountType.objects.create(name='Cuenta corriente')
        PropertyType.objects.create(name='Departamento')
        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, ignore_errors=True)
        settings = override_settings(MEDIA_ROOT=media)
        settings.enable()
        self.addCleanup(settings.disable)
        uf = mock.patch('core.uf_utils.get_uf_value', return_value=40000.0)
        uf.start()
        self.addCleanup(uf.stop)
        call_command('seed_smoke', '--allow-prod', '--password', PASSWORD, stdout=io.StringIO())

    def test_api_checks_pass(self):
        app = smoke.AppSmoke(self.live_server_url, 'humo@nua.cl', PASSWORD, max_dashboard_ms=10_000)
        report = smoke.Report()
        with contextlib.redirect_stdout(io.StringIO()):
            for name, check in app.checks():
                if name.startswith('API:'):
                    report.run(name, check)
        self.assertEqual(report.failed, [])
        self.assertEqual(len(report.results), 7)
        self.assertTrue(all(outcome == 'ok' for outcome, _, _ in report.results), report.results)

    def test_a_wrong_password_fails_the_login_and_skips_the_rest(self):
        app = smoke.AppSmoke(self.live_server_url, 'humo@nua.cl', 'otra-clave', max_dashboard_ms=10_000)
        report = smoke.Report()
        with contextlib.redirect_stdout(io.StringIO()):
            for name, check in app.checks():
                if name.startswith('API:'):
                    report.run(name, check)
        outcomes = [outcome for outcome, _, _ in report.results]
        self.assertEqual(outcomes[:2], ['ok', 'FALLA'])
        self.assertIn('omitido', outcomes)
