from rest_framework import serializers
from .services import DEFAULT_COMUNA, ScoringService

class ScoringInputSerializer(serializers.Serializer):
    comuna = serializers.CharField(max_length=100, default=DEFAULT_COMUNA)
    region = serializers.CharField(max_length=100, required=False, allow_blank=True)
    tipo_propiedad = serializers.ChoiceField(choices=["Departamento", "Casa"], default="Departamento")
    monto_arriendo_clp = serializers.IntegerField(min_value=1, max_value=50000000, default=450000)
    sueldo_liquido_clp = serializers.IntegerField(min_value=1, max_value=100000000, default=1500000)
    duracion_meses = serializers.IntegerField(min_value=1, max_value=120, default=12)
    edad_arrendatario = serializers.IntegerField(min_value=18, max_value=120, default=35)
    antiguedad_laboral_meses = serializers.IntegerField(min_value=0, max_value=600, default=24)
    morosidad_previa_dicom = serializers.IntegerField(min_value=0, max_value=1, default=0)
    atrasos_ultimos_6m = serializers.IntegerField(min_value=0, max_value=6, default=0)
    dias_atraso_promedio = serializers.FloatField(min_value=0.0, max_value=180.0, default=0.0)

    # El modelo trata un valor categórico desconocido como faltante y aun así entrega un
    # resultado, por lo que comuna y región se validan contra la metadata del entrenamiento.
    def _validate_known(self, field, value, label):
        known = ScoringService.get_instance().get_known_categories().get(field)
        if known and value not in known:
            raise serializers.ValidationError(
                f"{label} '{value}' no existe en los datos de entrenamiento del modelo."
            )
        return value

    def validate_comuna(self, value):
        return self._validate_known("comuna", value, "La comuna")

    def validate_region(self, value):
        if not value:
            return value
        return self._validate_known("region", value, "La región")

class RiskFactorSerializer(serializers.Serializer):
    severity = serializers.CharField()
    message = serializers.CharField()

class ScoringOutputSerializer(serializers.Serializer):
    risk_score = serializers.FloatField()
    delinquency_probability = serializers.FloatField()
    delinquency_percentage = serializers.FloatField()
    risk_level = serializers.CharField()
    risk_color = serializers.CharField()
    is_high_risk = serializers.BooleanField()
    ratio_arriendo_sueldo = serializers.FloatField()
    ratio_percentage = serializers.FloatField()
    risk_factors = RiskFactorSerializer(many=True)
    recommendation = serializers.CharField()
    evaluated_features = serializers.DictField()
