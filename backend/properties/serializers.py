from rest_framework import serializers
from .models import Property, PropertyType, Rental, PropertyImage, Payment, Expense

class PropertyImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = PropertyImage
        fields = ('id', 'image', 'is_main', 'created_at')

class PropertyTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = PropertyType
        fields = '__all__'

class PropertySerializer(serializers.ModelSerializer):
    town_name = serializers.CharField(source='town.name', read_only=True)
    property_type_name = serializers.CharField(source='property_type.name', read_only=True)
    landlord_name = serializers.SerializerMethodField()
    current_tenant_name = serializers.SerializerMethodField()
    is_rented = serializers.SerializerMethodField()
    images = PropertyImageSerializer(many=True, read_only=True)
    
    # Detail fields
    town_detail = serializers.SerializerMethodField()

    class Meta:
        model = Property
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at', 'created_by', 'updated_by')

    def get_town_detail(self, obj):
        if obj.town:
            return {
                'id': obj.town.id,
                'name': obj.town.name,
                'region': obj.town.region.id if obj.town.region else None
            }
        return None

    def get_landlord_name(self, obj):
        if obj.landlord:
            return f"{obj.landlord.name} {obj.landlord.surname}".strip()
        return "N/A"

    def get_is_rented(self, obj):
        return obj.available == False

    def get_current_tenant_name(self, obj):
        if obj.available == False:
            rental = obj.rentals.filter(active=True).order_by('-created_at').first()
            if rental and rental.tenant:
                return f"{rental.tenant.name} {rental.tenant.surname}".strip()
        return "N/A"

class RentalSerializer(serializers.ModelSerializer):
    tenant_detail = serializers.SerializerMethodField()
    property_detail = serializers.SerializerMethodField()

    class Meta:
        model = Rental
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at', 'created_by', 'updated_by')

    def get_tenant_detail(self, obj):
        if obj.tenant:
            return {
                'id': obj.tenant.id,
                'full_name': f"{obj.tenant.name} {obj.tenant.surname}".strip(),
                'rut': obj.tenant.rut
            }
        return None

    def get_property_detail(self, obj):
        if obj.property:
            return {
                'id': obj.property.id,
                'street_name': obj.property.street_name,
                'num1': obj.property.num1,
                'town_name': obj.property.town.name if obj.property.town else "N/A"
            }
        return None

    # Condiciones que definen el calendario de pagos generado al crear el contrato.
    # Cambiarlas después dejaría los pagos desalineados con el contrato.
    IMMUTABLE_TERMS = {
        'property': 'la propiedad',
        'tenant': 'el arrendatario',
        'price_clp': 'el valor del arriendo',
        'duration_months': 'la duración',
        'start_date': 'la fecha de inicio',
        'is_prorated': 'el prorrateo',
        'prorated_amount': 'el monto prorrateado',
    }

    def _validate_immutable_terms(self, attrs):
        errors = {
            field: (
                f"No se puede modificar {label} de un contrato existente. "
                "Para cambiar las condiciones, finaliza este contrato y crea uno nuevo."
            )
            for field, label in self.IMMUTABLE_TERMS.items()
            if field in attrs and attrs[field] != getattr(self.instance, field)
        }
        if errors:
            raise serializers.ValidationError(errors)

    def validate(self, attrs):
        if self.instance is not None:
            self._validate_immutable_terms(attrs)

        prop = attrs.get('property')
        # If creating a new rental, ensure the property is available and active
        if not self.instance and prop:
            if not prop.available:
                raise serializers.ValidationError({
                    'property': 'Esta propiedad ya se encuentra arrendada y no está disponible.'
                })
            if not prop.active:
                raise serializers.ValidationError({
                    'property': 'Esta propiedad se encuentra inactiva.'
                })

        price = attrs.get('price_clp')
        if price is not None and price <= 0:
            raise serializers.ValidationError({
                'price_clp': 'El valor del arriendo debe ser mayor a 0 CLP.'
            })

        duration = attrs.get('duration_months')
        if duration is not None and duration < 1:
            raise serializers.ValidationError({
                'duration_months': 'La duración del contrato debe ser de al menos 1 mes.'
            })

        is_prorated = attrs.get('is_prorated', False)
        prorated_amount = attrs.get('prorated_amount')
        if is_prorated and (prorated_amount is None or prorated_amount <= 0):
            raise serializers.ValidationError({
                'prorated_amount': 'Si el contrato es prorrateado, debe indicar un monto proporcional mayor a 0.'
            })

        return attrs

class PaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at', 'receipt_pdf')

class ExpenseSerializer(serializers.ModelSerializer):
    property_name = serializers.CharField(source='property.street_name', read_only=True)
    
    class Meta:
        model = Expense
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at')
