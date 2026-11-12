from rest_framework import serializers

from core.utils import format_rut
from .models import Organization, OrganizationKind


class OrganizationSerializer(serializers.ModelSerializer):
    """
    Datos de la corredora (Configuración > Corredora). El tipo, el RUT y el nombre legal (razón social o
    nombres y apellidos) son su identidad legal: aquí son de solo lectura y los corrige el staff de Nua.
    El resto lo editan el titular y los administradores.
    """

    kind_display = serializers.CharField(source='get_kind_display', read_only=True)
    legal_display = serializers.CharField(read_only=True)
    town_detail = serializers.SerializerMethodField()

    class Meta:
        model = Organization
        fields = (
            'id', 'kind', 'kind_display', 'rut', 'legal_display', 'display_name', 'first_names', 'last_names',
            'legal_name', 'legal_representative_name', 'legal_representative_rut', 'business_activity',
            'street', 'street_number', 'unit', 'town', 'town_detail', 'phone', 'email', 'billing_email',
            'timezone', 'logo', 'bank', 'bank_account_type', 'bank_account_number', 'created_at',
        )
        read_only_fields = ('id', 'kind', 'rut', 'first_names', 'last_names', 'legal_name', 'created_at')

    def get_town_detail(self, obj):
        town = obj.town
        region = town.region
        return {'id': town.id, 'name': town.name, 'region': {'id': region.id, 'name': region.name} if region else None}

    def validate_legal_representative_rut(self, value):
        return format_rut(value) if value else value

    def validate(self, attrs):
        instance = self.instance

        def current(field):
            value = attrs[field] if field in attrs else getattr(instance, field, '')
            return value.strip() if isinstance(value, str) else value

        errors = {}
        for field, message in (('display_name', 'Falta el nombre que ven tus clientes.'),
                               ('street', 'Falta la calle del domicilio.'),
                               ('street_number', 'Falta el número del domicilio.')):
            if not current(field):
                errors[field] = message
        if instance is not None and instance.kind == OrganizationKind.LEGAL:
            for field, message in (('business_activity', 'Falta el giro de la empresa.'),
                                   ('legal_representative_name', 'Falta el nombre del representante legal.'),
                                   ('legal_representative_rut', 'Falta el RUT del representante legal.')):
                if not current(field):
                    errors[field] = message
        if errors:
            raise serializers.ValidationError(errors)
        return attrs

    def update(self, instance, validated_data):
        old_logo = instance.logo.name if instance.logo else None
        instance = super().update(instance, validated_data)
        # Al reemplazar o quitar el logo se borra el archivo anterior (como las fotos y las boletas).
        if old_logo and 'logo' in validated_data and (not instance.logo or instance.logo.name != old_logo):
            instance.logo.storage.delete(old_logo)
        return instance
