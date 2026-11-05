from rest_framework import serializers
from core.utils import format_rut
from .models import Person, PersonType

TYPE_LABELS = {PersonType.LANDLORD: "propietario", PersonType.TENANT: "arrendatario"}


class PersonSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    bank_name = serializers.CharField(source='bank.name', read_only=True)
    bank_account_type_display = serializers.CharField(source='bank_account_type.name', read_only=True)
    bank_id = serializers.IntegerField(source='bank.id', read_only=True)
    account_type_id = serializers.IntegerField(source='bank_account_type.id', read_only=True)
    next_payment_date = serializers.SerializerMethodField()
    # Opcional en la entrada: en /api/landlords/ y /api/tenants/ lo fija el endpoint.
    type = serializers.ChoiceField(choices=PersonType.choices, required=False)

    class Meta:
        model = Person
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at', 'created_by', 'updated_by')
        # La unicidad (rut, tipo) se valida en validate() con un mensaje en español;
        # la restricción unique_person_rut_per_type de la BD queda como respaldo.
        validators = []

    def get_full_name(self, obj):
        return f"{obj.name} {obj.surname}"

    def get_next_payment_date(self, obj):
        if obj.type != 'tenant':
            return None

        active_rental = obj.rentals.filter(active=True).first()
        if not active_rental:
            return None

        next_unpaid = active_rental.payments.filter(payment_date__isnull=True).order_by('due_date').first()

        if next_unpaid:
            return next_unpaid.due_date.strftime("%Y-%m-%d")

        return None

    def validate_rut(self, value):
        # El validador del modelo ya comprobó el dígito verificador; aquí se lleva al
        # formato canónico para que la búsqueda de duplicados no dependa de cómo se escribió.
        return format_rut(value)

    def validate(self, attrs):
        endpoint_type = self.context.get('person_type')
        if endpoint_type:
            requested = attrs.get('type')
            if requested and requested != endpoint_type:
                label = TYPE_LABELS.get(endpoint_type, endpoint_type)
                raise serializers.ValidationError({
                    'type': f"Este endpoint solo registra personas de tipo {label}."
                })
            attrs['type'] = endpoint_type

        person_type = attrs.get('type') or getattr(self.instance, 'type', None)
        if not person_type:
            raise serializers.ValidationError({'type': "Debes indicar el tipo de persona."})

        rut = attrs.get('rut') or getattr(self.instance, 'rut', None)
        if rut:
            query = Person.objects.filter(rut=rut, type=person_type)
            if self.instance is not None:
                query = query.exclude(pk=self.instance.pk)
            if query.exists():
                type_label = TYPE_LABELS.get(person_type, "persona")
                raise serializers.ValidationError({"rut": f"Ya existe un {type_label} registrado con este RUT."})
        return attrs
