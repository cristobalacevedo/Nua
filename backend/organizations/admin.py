from django.contrib import admin
from simple_history.admin import SimpleHistoryAdmin

from .models import Organization


@admin.register(Organization)
class OrganizationAdmin(SimpleHistoryAdmin):
    """
    Mientras no exista la consola de plataforma, el tipo, el RUT y el nombre legal de una corredora
    (por ejemplo, los de la "Corredora inicial" que creó la migración) se corrigen aquí.
    """

    list_display = ('display_name', 'kind', 'rut', 'town', 'created_at')
    list_filter = ('kind',)
    search_fields = ('display_name', 'legal_name', 'first_names', 'last_names', 'rut')
