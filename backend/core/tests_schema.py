"""
Contrato de la API (anexos/plan-pruebas-automatizadas.md, sección 5.2): el esquema OpenAPI versionado en
backend/openapi.json es la línea base. Si la API cambia (un campo, un tipo, un endpoint) y el archivo no se
actualiza, esta prueba falla y muestra qué cambió; el frontend lo lee para validar sus datos de prueba
(src/types/contract.test.ts).

Para actualizarlo:
    docker compose exec backend python manage.py spectacular --format openapi-json --file openapi.json
"""
import json
from pathlib import Path

from django.test import SimpleTestCase, tag
from drf_spectacular.drainage import GENERATOR_STATS
from drf_spectacular.generators import SchemaGenerator
from drf_spectacular.renderers import OpenApiJsonRenderer

SCHEMA_FILE = Path(__file__).resolve().parent.parent / 'openapi.json'
UPDATE = 'docker compose exec backend python manage.py spectacular --format openapi-json --file openapi.json'


def generated_schema():
    # Los avisos de drf-spectacular (campos sin tipo) ya los muestra el comando; aquí solo se compara.
    with GENERATOR_STATS.silence():
        schema = SchemaGenerator().get_schema(request=None, public=True)
    return json.loads(OpenApiJsonRenderer().render(schema, renderer_context={}))


@tag('integration', 'regresion')
class ApiSchemaTests(SimpleTestCase):
    def test_the_versioned_schema_is_up_to_date(self):
        current = generated_schema()
        saved = json.loads(SCHEMA_FILE.read_text(encoding='utf-8'))
        added = sorted(set(current['paths']) - set(saved['paths']))
        removed = sorted(set(saved['paths']) - set(current['paths']))
        self.assertEqual((added, removed), ([], []), f'Endpoints nuevos o quitados. Actualiza con: {UPDATE}')
        changed = sorted(name for name in set(current['components']['schemas']) | set(saved['components']['schemas'])
                         if current['components']['schemas'].get(name) != saved['components']['schemas'].get(name))
        self.assertEqual(changed, [], f'Cambiaron estos esquemas. Revisa el frontend y actualiza con: {UPDATE}')
        self.assertEqual(current, saved, f'El esquema cambió. Actualiza con: {UPDATE}')

    def test_the_risk_model_inputs_are_the_documented_ones(self):
        """Las variables del modelo (ml/serializers.py) que el frontend envía (services/scoringService.ts)."""
        properties = generated_schema()['components']['schemas']['ScoringInput']['properties']
        self.assertEqual(set(properties), {
            'comuna', 'region', 'tipo_propiedad', 'monto_arriendo_clp', 'sueldo_liquido_clp', 'duracion_meses',
            'edad_arrendatario', 'antiguedad_laboral_meses', 'morosidad_previa_dicom', 'atrasos_ultimos_6m',
            'dias_atraso_promedio',
        })
