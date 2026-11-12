from django.contrib import admin
from simple_history.admin import SimpleHistoryAdmin

from .models import Organization, OrganizationUsage, Plan, Subscription


class SubscriptionInline(admin.StackedInline):
    """
    El estado no se edita aquí: las transiciones (suspender, reactivar, cancelar…) pasan por
    organizations/subscriptions.py, con `manage.py subscription` mientras no exista la consola.
    """

    model = Subscription
    can_delete = False
    fields = ('plan', 'status', 'trial_ends_at', 'next_billing_date', 'status_changed_at', 'status_reason')
    readonly_fields = ('status', 'status_changed_at', 'status_reason')


class UsageInline(admin.StackedInline):
    model = OrganizationUsage
    can_delete = False
    readonly_fields = [f.name for f in OrganizationUsage._meta.fields if f.name not in ('id', 'organization')]

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Organization)
class OrganizationAdmin(SimpleHistoryAdmin):
    """
    Mientras no exista la consola de plataforma, el tipo, el RUT y el nombre legal de una corredora
    (por ejemplo, los de la "Corredora inicial" que creó la migración) y sus ajustes de límites por
    sobre el plan se corrigen aquí.
    """

    list_display = ('display_name', 'kind', 'rut', 'town', 'created_at')
    list_filter = ('kind', 'subscription__status', 'subscription__plan')
    search_fields = ('display_name', 'legal_name', 'first_names', 'last_names', 'rut')
    inlines = [SubscriptionInline, UsageInline]


@admin.register(Plan)
class PlanAdmin(SimpleHistoryAdmin):
    list_display = ('name', 'code', 'organization_kind', 'price_uf', 'max_properties', 'max_users', 'max_storage_mb',
                    'includes_risk', 'is_offered')
    list_filter = ('organization_kind', 'is_offered', 'includes_risk')

    def has_delete_permission(self, request, obj=None):
        # Un plan con suscripciones no se borra (PROTECT): se retira de la oferta.
        return obj is None or not obj.subscriptions.exists()
