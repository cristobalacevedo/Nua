from rest_framework import serializers

class ScoringInputSerializer(serializers.Serializer):
    comuna = serializers.CharField(max_length=100, default="Santiago Centro")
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
