"""
Fuentes de la UF con las respuestas HTTP simuladas (anexos/plan-pruebas-automatizadas.md, sección 5.1,
punto 6): se usa la primera que entrega un valor válido, en orden mindicador.cl → findic.cl → boostr, y
cualquier falla (caída, timeout, JSON roto, forma distinta, valor imposible) pasa a la siguiente.
"""
from django.test import SimpleTestCase, tag
import requests
import responses

from core.uf_utils import UF_SOURCES, get_uf_value

MINDICADOR, FINDIC, BOOSTR = (url for url, _ in UF_SOURCES)


def serie(value):
    return {'serie': [{'fecha': '2026-12-08T03:00:00.000Z', 'valor': value}]}


@tag('integration', 'RF06')
class UFSourceTests(SimpleTestCase):
    @responses.activate
    def test_the_first_source_that_answers_wins_and_the_rest_are_not_called(self):
        responses.get(MINDICADOR, json=serie(39643.29))
        self.assertEqual(get_uf_value(), 39643.29)
        self.assertEqual(len(responses.calls), 1)

    @responses.activate
    def test_each_kind_of_failure_moves_to_the_next_source(self):
        failures = {
            'error 500': dict(status=500, json={'error': 'interno'}),
            'error 404': dict(status=404, body='no encontrado'),
            'timeout': dict(body=requests.exceptions.ConnectTimeout('tardó demasiado')),
            'sin conexión': dict(body=requests.exceptions.ConnectionError('sin red')),
            'JSON roto': dict(body='{"serie": [', content_type='application/json'),
            'HTML': dict(body='<html>mantención</html>', content_type='text/html'),
            'otra forma': dict(json={'valor': 39643.29}),
            'serie vacía': dict(json={'serie': []}),
            'valor nulo': dict(json=serie(None)),
            'valor cero': dict(json=serie(0)),
            'valor negativo': dict(json=serie(-1)),
            'valor con coma': dict(json=serie('39.643,29')),
            'valor NaN': dict(json=serie('NaN')),
            'valor infinito': dict(json=serie('Infinity')),
        }
        for name, failure in failures.items():
            with self.subTest(name):
                responses.reset()
                responses.get(MINDICADOR, **failure)
                responses.get(FINDIC, json=serie(39650.0))
                with self.assertLogs('core.uf_utils', level='WARNING'):
                    self.assertEqual(get_uf_value(), 39650.0)

    @responses.activate
    def test_the_third_source_has_its_own_shape(self):
        responses.get(MINDICADOR, status=503)
        responses.get(FINDIC, status=503)
        responses.get(BOOSTR, json={'status': 'success', 'data': {'value': 39661.1, 'date': '2026-12-08'}})
        with self.assertLogs('core.uf_utils', level='WARNING'):
            self.assertEqual(get_uf_value(), 39661.1)
        self.assertEqual([call.request.url for call in responses.calls], [MINDICADOR, FINDIC, BOOSTR])

    @responses.activate
    def test_without_any_source_there_is_no_value_and_each_failure_is_logged(self):
        for url in (MINDICADOR, FINDIC, BOOSTR):
            responses.get(url, status=502)
        with self.assertLogs('core.uf_utils', level='WARNING') as logs:
            self.assertIsNone(get_uf_value())
        self.assertEqual(len(logs.records), 3)
