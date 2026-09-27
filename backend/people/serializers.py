from rest_framework import serializers
from .models import Person

class PersonSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    bank_name = serializers.CharField(source='bank.name', read_only=True)
    bank_account_type_display = serializers.CharField(source='bank_account_type.name', read_only=True)
    bank_id = serializers.IntegerField(source='bank.id', read_only=True)
    account_type_id = serializers.IntegerField(source='bank_account_type.id', read_only=True)
    next_payment_date = serializers.SerializerMethodField()

    class Meta:
        model = Person
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at', 'created_by', 'updated_by')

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

    def validate(self, attrs):
        rut = attrs.get('rut')
        person_type = attrs.get('type')
        if rut and person_type:
            instance = getattr(self, 'instance', None)
            query = Person.objects.filter(rut=rut, type=person_type)
            if instance:
                query = query.exclude(pk=instance.pk)
            if query.exists():
                type_label = "propietario" if person_type == "landlord" else "arrendatario" if person_type == "tenant" else "persona"
                raise serializers.ValidationError({"rut": f"Ya existe un {type_label} registrado con este RUT."})
        return attrs
