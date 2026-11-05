import django_filters

from core.utils import format_rut
from .models import Person


class PersonFilter(django_filters.FilterSet):
    # El RUT se guarda en formato canónico: se normaliza también el valor buscado para que
    # ?rut=11111111-1 y ?rut=11.111.111-1 encuentren a la misma persona.
    rut = django_filters.CharFilter(method='filter_rut')

    class Meta:
        model = Person
        fields = ['rut', 'email']

    def filter_rut(self, queryset, name, value):
        return queryset.filter(rut=format_rut(value))
