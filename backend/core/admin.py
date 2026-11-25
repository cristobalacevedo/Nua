from django.contrib import admin

from .models import UFValue


@admin.register(UFValue)
class UFValueAdmin(admin.ModelAdmin):
    """Valores de la UF guardados por `core/uf_utils.py` (o `manage.py sync_uf`). Solo lectura."""

    list_display = ('date', 'value', 'updated_at')
    date_hierarchy = 'date'
    readonly_fields = ('date', 'value', 'created_at', 'updated_at')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False
