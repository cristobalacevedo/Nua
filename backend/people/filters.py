import django_filters
from django.db.models import Exists, OuterRef
from rest_framework.filters import SearchFilter

from core.encryption import blind_index
from core.utils import format_rut
from organizations.scoping import OrganizationFilterSet
from .models import Person


class PersonFilter(OrganizationFilterSet):
    # El RUT se guarda en formato canónico: se normaliza también el valor buscado para que
    # ?rut=11111111-1 y ?rut=11.111.111-1 encuentren a la misma persona.
    rut = django_filters.CharFilter(method='filter_rut')
    # El correo va cifrado: se busca completo, por su índice ciego.
    email = django_filters.CharFilter(method='filter_email')
    # ?has_active_rental=false: arrendatarios libres para un contrato nuevo.
    has_active_rental = django_filters.BooleanFilter(method='filter_has_active_rental')

    class Meta:
        model = Person
        fields = ['rut', 'active']

    def filter_rut(self, queryset, name, value):
        return queryset.filter(rut=format_rut(value))

    def filter_email(self, queryset, name, value):
        return queryset.filter(email_index=blind_index(value))

    def filter_has_active_rental(self, queryset, name, value):
        from properties.models import Rental  # properties importa people: se importa aquí para no hacer un ciclo

        active = Exists(Rental.objects.filter(tenant=OuterRef('pk'), active=True))
        return queryset.filter(active) if value else queryset.exclude(active)


class PersonSearchFilter(SearchFilter):
    """
    `?search=` por nombre, apellidos o RUT y, si una palabra es un correo, por el correo completo: va cifrado
    en la base y no se puede buscar por partes.
    """

    def filter_queryset(self, request, queryset, view):
        for term in super().get_search_terms(request):
            if '@' in term:
                queryset = queryset.filter(email_index=blind_index(term))
        return super().filter_queryset(request, queryset, view)

    def get_search_terms(self, request):
        return [term for term in super().get_search_terms(request) if '@' not in term]
