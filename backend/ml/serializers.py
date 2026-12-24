from rest_framework import serializers
from organizations.scoping import OrganizationScopedSerializer
from people.models import PersonType
from properties.models import RiskAssessment
from properties.refs import person_ref
from .services import DEFAULT_COMUNA, ScoringService

# Bajo esto el sueldo es un error de tipeo (p. ej. escrito en miles), no un sueldo.
MIN_SALARY_CLP = 100_000
# Edad desde la que se puede trabajar en Chile.
MIN_WORKING_AGE = 15


class ScoringInputSerializer(serializers.Serializer):
    """
    Entradas del modelo. El modelo entrega un resultado con cualquier número, así que aquí se rechaza lo que no
    puede ser cierto (DEF-17). Mismas reglas que scoringInputError (frontend/src/utils/scoring.ts), con la tabla
    compartida testdata/riesgo.json.
    """
    comuna = serializers.CharField(max_length=100, default=DEFAULT_COMUNA)
    region = serializers.CharField(max_length=100, required=False, allow_blank=True)
    tipo_propiedad = serializers.ChoiceField(choices=["Departamento", "Casa"], default="Departamento")
    monto_arriendo_clp = serializers.IntegerField(min_value=1, max_value=50000000, default=450000)
    sueldo_liquido_clp = serializers.IntegerField(
        min_value=MIN_SALARY_CLP, max_value=100000000, default=1500000,
        error_messages={'min_value': 'El sueldo líquido debe ser de al menos $100.000: revisa que no le falten ceros.'},
    )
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

    def validate(self, attrs):
        if attrs['antiguedad_laboral_meses'] > (attrs['edad_arrendatario'] - MIN_WORKING_AGE) * 12:
            raise serializers.ValidationError(
                {'antiguedad_laboral_meses': 'Los meses en su empleo no calzan con la edad del postulante.'})
        late, days = attrs['atrasos_ultimos_6m'], attrs['dias_atraso_promedio']
        if days > 0 and not late:
            raise serializers.ValidationError(
                {'dias_atraso_promedio': 'Hay días de atraso, pero ninguna cuota con atraso: corrige uno de los dos.'})
        if late and not days:
            raise serializers.ValidationError(
                {'dias_atraso_promedio': 'Hay cuotas con atraso: indica de cuántos días fue en promedio.'})
        return attrs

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


class RiskAssessmentSerializer(OrganizationScopedSerializer):
    """
    Evaluación guardada (B7). Al crearla se envían las entradas del modelo y, opcionalmente, el
    arrendatario y su contrato; el resultado lo calcula el backend (no se confía en el cliente).
    """
    inputs = ScoringInputSerializer()
    person_detail = serializers.SerializerMethodField()

    class Meta:
        model = RiskAssessment
        fields = ('id', 'organization', 'person', 'person_detail', 'rental', 'inputs', 'score', 'probability', 'level',
                  'rent_to_income', 'factors', 'recommendation', 'model_version', 'created_at', 'created_by')
        read_only_fields = ('score', 'probability', 'level', 'rent_to_income', 'factors', 'recommendation',
                            'model_version', 'created_at', 'created_by')

    def get_person_detail(self, obj):
        return person_ref(obj.person) if obj.person_id else None

    def validate(self, attrs):
        person, rental = attrs.get('person'), attrs.get('rental')
        if person is not None and person.type != PersonType.TENANT:
            raise serializers.ValidationError({'person': 'La evaluación se guarda en la ficha de un arrendatario.'})
        if rental is not None:
            if person is None:
                attrs['person'] = rental.tenant
            elif rental.tenant_id != person.id:
                raise serializers.ValidationError({'rental': 'El contrato no es de ese arrendatario.'})
        return attrs

    def create(self, validated_data):
        inputs = dict(validated_data.pop('inputs'))
        service = ScoringService.get_instance()
        result = service.predict(inputs)
        request = self.context.get('request')
        return RiskAssessment.objects.create(
            inputs=inputs,
            score=float(result['risk_score']),
            probability=float(result['delinquency_probability']),
            level=result['risk_level'],
            rent_to_income=float(result['ratio_arriendo_sueldo']),
            factors=result['risk_factors'],
            recommendation=result['recommendation'],
            model_version=service.model_version,
            created_by=validated_data.pop('created_by', None)
            or (request.user if request and request.user.is_authenticated else None),
            **validated_data,
        )
