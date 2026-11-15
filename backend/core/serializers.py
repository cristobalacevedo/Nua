import re

from rest_framework import serializers
from .models import Country, Region, Town, Bank, BankAccountType, Notification
from .public_ids import PublicIdModelSerializer

class CountrySerializer(serializers.ModelSerializer):
    class Meta:
        model = Country
        fields = '__all__'

class RegionSerializer(serializers.ModelSerializer):
    # Cuántas comunas tiene (Catálogos lo resume sin pedir las ~350 comunas).
    towns_count = serializers.SerializerMethodField()

    class Meta:
        model = Region
        fields = '__all__'

    def get_towns_count(self, obj) -> int:
        count = getattr(obj, 'towns_count', None)  # anotado en RegionViewSet
        return obj.towns.count() if count is None else count

class TownSerializer(serializers.ModelSerializer):
    region_name = serializers.CharField(source='region.name', read_only=True)
    class Meta:
        model = Town
        fields = '__all__'

class BankSerializer(serializers.ModelSerializer):
    class Meta:
        model = Bank
        fields = '__all__'

class BankAccountTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = BankAccountType
        fields = '__all__'

class NotificationSerializer(PublicIdModelSerializer):
    # Ruta interna de la app: empieza con "/" y no con "//" (que el navegador trata como
    # otro dominio). Sin espacios ni "\", que algunos navegadores convierten en "/".
    INTERNAL_LINK_RE = re.compile(r'^/(?!/)[^\s\\]*$')

    class Meta:
        model = Notification
        fields = '__all__'
        read_only_fields = ('user', 'created_at', 'updated_at')

    def validate_link(self, value):
        if value and not self.INTERNAL_LINK_RE.match(value):
            raise serializers.ValidationError(
                "El enlace debe ser una ruta interna de la aplicación, por ejemplo /dashboard/arriendos."
            )
        return value
