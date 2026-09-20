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
