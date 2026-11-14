from django.contrib import admin

from .models import AuditEntry


@admin.register(AuditEntry)
class AuditEntryAdmin(admin.ModelAdmin):
    """Solo lectura: la auditoría no se edita ni se borra (plan, sección 4.9)."""

    list_display = ('created_at', 'action', 'actor', 'actor_role', 'organization', 'target_type', 'target_id', 'ip')
    list_filter = ('action', 'actor_role')
    search_fields = ('action', 'actor__email', 'target_id', 'reason')
    readonly_fields = [f.name for f in AuditEntry._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
