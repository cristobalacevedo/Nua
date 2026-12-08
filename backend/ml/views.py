from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import mixins, status, viewsets
from drf_spectacular.utils import extend_schema
from organizations.policies import ORGANIZATION_PERMISSIONS, RiskFeaturePolicy
from organizations.scoping import OrganizationScopedMixin
from properties.models import RiskAssessment
from .serializers import RiskAssessmentSerializer, ScoringInputSerializer, ScoringOutputSerializer
from .services import ScoringService

class ScoringPredictView(APIView):
    """
    Endpoint para calcular el Scoring de Riesgo de Morosidad con IA (LightGBM).
    Requiere sesión y que el plan de la corredora incluya Riesgo (plan_feature). Calcular no guarda
    nada: también funciona con la cuenta en solo lectura.
    """

    permission_classes = [*ORGANIZATION_PERMISSIONS, RiskFeaturePolicy]
    allowed_when_read_only = True

    @extend_schema(
        request=ScoringInputSerializer,
        responses={200: ScoringOutputSerializer},
        description="Calcula la probabilidad de morosidad y retorna el score de riesgo (0-100), alertas y recomendación."
    )
    def post(self, request):
        serializer = ScoringInputSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        service = ScoringService.get_instance()
        try:
            result = service.predict(serializer.validated_data)
            return Response(result, status=status.HTTP_200_OK)
        except Exception as e:
            return Response(
                {"error": f"Error interno en la inferencia del modelo: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

class ScoringOptionsView(APIView):
    """
    Retorna opciones de configuración, regiones y comunas completas de Chile y perfiles de prueba.
    """

    permission_classes = [*ORGANIZATION_PERMISSIONS, RiskFeaturePolicy]

    def get(self, request):
        import os
        import json
        from core.models import Region

        regiones_list = []
        comuna_region_map = {}
        all_comunas = []

        try:
            for reg in Region.objects.prefetch_related('towns').order_by('id'):
                town_names = list(reg.towns.order_by('name').values_list('name', flat=True))
                regiones_list.append({
                    "id": reg.id,
                    "name": reg.name,
                    "comunas": town_names
                })
                for t_name in town_names:
                    comuna_region_map[t_name] = reg.name
                    all_comunas.append(t_name)
        except Exception:
            pass

        if not regiones_list:
            json_path = os.path.join(os.path.dirname(__file__), "data", "chile_regions_towns.json")
            if os.path.exists(json_path):
                with open(json_path, "r", encoding="utf-8") as f:
                    regiones_list = json.load(f)
                    for reg in regiones_list:
                        for c in reg.get("comunas", []):
                            comuna_region_map[c] = reg["name"]
                            all_comunas.append(c)

        all_comunas = sorted(list(set(all_comunas)))

        presets = {
            "solvente": {
                "nombre": "Perfil Solvente (Bajo Riesgo)",
                "region": "Región Metropolitana de Santiago",
                "comuna": "Providencia",
                "tipo_propiedad": "Departamento",
                "monto_arriendo_clp": 650000,
                "sueldo_liquido_clp": 2600000,
                "duracion_meses": 12,
                "edad_arrendatario": 34,
                "antiguedad_laboral_meses": 36,
                "morosidad_previa_dicom": 0,
                "atrasos_ultimos_6m": 0,
                "dias_atraso_promedio": 0.0
            },
            "medio": {
                "nombre": "Perfil Límite (Riesgo Moderado)",
                "region": "Región Metropolitana de Santiago",
                "comuna": "San Miguel",
                "tipo_propiedad": "Departamento",
                "monto_arriendo_clp": 430000,
                "sueldo_liquido_clp": 1200000,
                "duracion_meses": 12,
                "edad_arrendatario": 28,
                "antiguedad_laboral_meses": 14,
                "morosidad_previa_dicom": 0,
                "atrasos_ultimos_6m": 1,
                "dias_atraso_promedio": 4.5
            },
            "riesgoso": {
                "nombre": "Perfil Crítico (Alto Riesgo / DICOM)",
                "region": "Región Metropolitana de Santiago",
                "comuna": "Estación Central",
                "tipo_propiedad": "Departamento",
                "monto_arriendo_clp": 380000,
                "sueldo_liquido_clp": 780000,
                "duracion_meses": 12,
                "edad_arrendatario": 25,
                "antiguedad_laboral_meses": 4,
                "morosidad_previa_dicom": 1,
                "atrasos_ultimos_6m": 3,
                "dias_atraso_promedio": 18.0
            }
        }

        return Response({
            "regiones": regiones_list,
            "comunas": all_comunas,
            "tipos_propiedad": ["Departamento", "Casa"],
            "comuna_region_map": comuna_region_map,
            "presets": presets
        })



class RiskAssessmentViewSet(OrganizationScopedMixin, mixins.CreateModelMixin, mixins.ListModelMixin,
                            mixins.RetrieveModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """
    Evaluaciones de riesgo guardadas (B7): ?person= y ?rental= para las fichas, de la más reciente
    a la más antigua. No se editan: si cambian los datos, se evalúa de nuevo.
    """
    queryset = RiskAssessment.objects.select_related('person', 'created_by').order_by('-created_at', '-id')
    serializer_class = RiskAssessmentSerializer
    # Guardar una evaluación exige que el plan incluya Riesgo; leer las guardadas, no.
    permission_classes = [*ORGANIZATION_PERMISSIONS, RiskFeaturePolicy]
    risk_feature_create_only = True
    filterset_fields = ['person', 'rental']
