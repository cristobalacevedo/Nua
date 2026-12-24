from rest_framework import serializers

from core.public_ids import PublicIdModelSerializer, get_by_public_id
from core.utils import format_rut
from .models import Organization, OrganizationKind, PropertyAccess
from .plans import check_storage_quota


class OrganizationSerializer(PublicIdModelSerializer):
    """
    Datos de la corredora (Configuración > Corredora). El tipo, el RUT y el nombre legal (razón social o
    nombres y apellidos) son su identidad legal: aquí son de solo lectura y los corrige el staff de Nua.
    El resto lo editan el titular y los administradores.
    """

    kind_display = serializers.CharField(source='get_kind_display', read_only=True)
    legal_display = serializers.CharField(read_only=True)
    town_detail = serializers.SerializerMethodField()
    # Propiedades sin corredor a cargo: con "solo las propias", solo las ven quienes ven todo (plan, 4.5).
    unassigned_properties = serializers.SerializerMethodField()

    class Meta:
        model = Organization
        fields = (
            'id', 'kind', 'kind_display', 'rut', 'legal_display', 'display_name', 'first_names', 'last_names',
            'legal_name', 'legal_representative_name', 'legal_representative_rut', 'business_activity',
            'street', 'street_number', 'unit', 'town', 'town_detail', 'phone', 'email', 'billing_email',
            'timezone', 'logo', 'bank', 'bank_account_type', 'bank_account_number', 'property_access',
            'remind_tenants', 'notify_overdue', 'unassigned_properties', 'created_at',
        )
        read_only_fields = ('id', 'kind', 'rut', 'first_names', 'last_names', 'legal_name', 'created_at')

    def get_town_detail(self, obj):
        town = obj.town
        region = town.region
        return {'id': town.id, 'name': town.name, 'region': {'id': region.id, 'name': region.name} if region else None}

    def get_unassigned_properties(self, obj) -> int:
        return obj.properties.filter(agent__isnull=True).count()

    def validate_legal_representative_rut(self, value):
        return format_rut(value) if value else value

    def validate_property_access(self, value):
        if self.instance is not None and self.instance.is_natural and value != PropertyAccess.ALL:
            raise serializers.ValidationError("En persona natural hay un solo usuario: ve todas las propiedades.")
        return value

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
        logo = attrs.get('logo')
        if logo and instance is not None:
            # El logo cuenta para el almacenamiento del plan; el anterior se libera al reemplazarlo.
            check_storage_quota(instance, logo.size, freed_bytes=instance.logo_size)
        return attrs

    def update(self, instance, validated_data):
        old_logo = instance.logo.name if instance.logo else None
        instance = super().update(instance, validated_data)
        # Al reemplazar o quitar el logo se borra el archivo anterior (como las fotos y las boletas).
        if old_logo and 'logo' in validated_data and (not instance.logo or instance.logo.name != old_logo):
            instance.logo.storage.delete(old_logo)
        return instance


class TransferOwnershipSerializer(serializers.Serializer):
    """
    El titular transfiere la titularidad a otra persona activa de su corredora y pasa a Administrador
    (plan, sección 4.2). Confirma con su contraseña.
    """

    new_titular = serializers.CharField()  # identificador público de la cuenta
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_password(self, value):
        if not self.context['request'].user.check_password(value):
            raise serializers.ValidationError("La contraseña no es correcta.")
        return value

    def validate_new_titular(self, value):
        from django.contrib.auth import get_user_model

        actor = self.context['request'].user
        candidate = get_by_public_id(get_user_model().objects.filter(organization_id=actor.organization_id), value)
        if candidate is None:
            raise serializers.ValidationError("No encontramos a esa persona en tu corredora.")
        if candidate.pk == actor.pk:
            raise serializers.ValidationError("Ya eres el titular.")
        if not candidate.is_active or candidate.last_login is None:
            raise serializers.ValidationError("El nuevo titular debe tener su cuenta activa y haber ingresado al menos una vez.")
        return candidate
