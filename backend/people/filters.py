import django_filters
from django.db.models import Exists, OuterRef

from core.utils import format_rut
from organizations.scoping import OrganizationFilterSet
from .models import Person


class PersonFilter(OrganizationFilterSet):
    # El RUT se guarda en formato canónico: se normaliza también el valor buscado para que
    # ?rut=11111111-1 y ?rut=11.111.111-1 encuentren a la misma persona.
    rut = django_filters.CharFilter(method='filter_rut')
    # ?has_active_rental=false: arrendatarios libres para un contrato nuevo.
    has_active_rental = django_filters.BooleanFilter(method='filter_has_active_rental')

    class Meta:
        model = Person
        fields = ['rut', 'email', 'active']

    def filter_rut(self, queryset, name, value):
        return queryset.filter(rut=format_rut(value))

    def filter_has_active_rental(self, queryset, name, value):
        from properties.models import Rental  # properties importa people: se importa aquí para no hacer un ciclo

        active = Exists(Rental.objects.filter(tenant=OuterRef('pk'), active=True))
        return queryset.filter(active) if value else queryset.exclude(active)
