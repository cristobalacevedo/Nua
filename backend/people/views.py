from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from django.db import transaction
from django.db.models import Count, Exists, OuterRef, Prefetch, ProtectedError, Subquery, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from core.viewsets import ProtectedDestroyMixin
from organizations.scoping import OrganizationFilterBackend, OrganizationScopedMixin
from properties.models import Payment, Property, Rental
from .filters import PersonFilter, PersonSearchFilter
from .models import Person, PersonType
from .serializers import PersonSerializer

# Orden alfabético de directorio, con id como desempate: la paginación necesita un orden
# total para que una persona no aparezca en dos páginas ni se pierda entre ellas.
PERSON_ORDERING = ('surname', 'name', 'id')
PERSON_SEARCH_FIELDS = ['name', 'surname', 'rut']  # y el correo completo (PersonSearchFilter)


def _count(queryset, field='landlord'):
    """Subconsulta con la cantidad de filas por persona (sin multiplicar filas con joins)."""
    return Coalesce(Subquery(queryset.order_by().values(field).annotate(n=Count('id')).values('n')), 0)


# B5. Propietarios: propiedades, cuántas están arrendadas y la suma mensual de sus arriendos vigentes.
LANDLORD_SUMMARY = {
    'properties_total': _count(Property.objects.filter(landlord=OuterRef('pk'))),
    'properties_rented': _count(Property.objects.filter(landlord=OuterRef('pk'), available=False)),
    'monthly_rent': Coalesce(Subquery(
        Rental.objects.filter(property__landlord=OuterRef('pk'), active=True).order_by()
        .values('property__landlord').annotate(total=Sum('price_clp')).values('total')), 0),
}

# B5. Arrendatarios: contrato vigente con su propiedad y cuotas ordenadas, y cuántos contratos tiene.
TENANT_ACTIVE_RENTALS = Prefetch(
    'rentals',
    queryset=Rental.objects.filter(active=True).select_related('property__town')
    .prefetch_related(Prefetch('payments', queryset=Payment.objects.order_by('due_date', 'id'))),
    to_attr='active_rentals',
)


class TypedPersonMixin:
    """Fija el tipo de persona del endpoint: /api/landlords/ no puede crear arrendatarios."""

    person_type = None

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context['person_type'] = self.person_type
        return context


class PersonViewSet(OrganizationScopedMixin, ProtectedDestroyMixin, viewsets.ModelViewSet):
    # Los mismos resúmenes precargados que /api/landlords/ y /api/tenants/: sin ellos, el serializer los
    # consultaba persona por persona (core/tests_robustness.py, NoNPlusOneTests).
    queryset = (Person.objects.all().select_related('bank', 'bank_account_type', 'created_by', 'updated_by')
                .prefetch_related(TENANT_ACTIVE_RENTALS)
                .annotate(**LANDLORD_SUMMARY,
                          rentals_total=_count(Rental.objects.filter(tenant=OuterRef('pk')), 'tenant'))
                .order_by(*PERSON_ORDERING))
    serializer_class = PersonSerializer
    filterset_class = PersonFilter
    protected_error_message = "No se puede eliminar esta persona porque tiene propiedades o contratos asociados."

    @action(detail=False, methods=['get'])
    def summary(self, request):
        """Cuántos propietarios y arrendatarios hay, cuántos arrendatarios tienen contrato vigente y cuántos deben cuotas."""
        persons = self.scope(Person.objects.all())
        tenants = persons.filter(type=PersonType.TENANT)
        overdue = self.scope(Payment.objects.all()).in_force().filter(
            payment_date__isnull=True, due_date__lt=timezone.localdate(), rental__active=True)
        return Response({
            'landlords': persons.filter(type=PersonType.LANDLORD).count(),
            'tenants': tenants.count(),
            'tenants_with_rental': tenants.filter(Exists(Rental.objects.filter(tenant=OuterRef('pk'), active=True))).count(),
            'tenants_overdue': overdue.values('rental__tenant').distinct().count(),
        })

class LandlordViewSet(OrganizationScopedMixin, TypedPersonMixin, viewsets.ModelViewSet):
    person_type = PersonType.LANDLORD
    queryset = (Person.objects.filter(type=PersonType.LANDLORD).select_related('bank', 'bank_account_type', 'created_by', 'updated_by')
                .annotate(**LANDLORD_SUMMARY).order_by(*PERSON_ORDERING))
    serializer_class = PersonSerializer
    filterset_class = PersonFilter
    filter_backends = [OrganizationFilterBackend, PersonSearchFilter]
    search_fields = PERSON_SEARCH_FIELDS

    def destroy(self, request, *args, **kwargs):
        landlord = self.get_object()
        active_props = landlord.properties.filter(active=True)
        if active_props.exists():
            return Response(
                {"detail": "No se puede eliminar este propietario porque tiene propiedades activas asociadas. Elimine o desvincule las propiedades primero."},
                status=status.HTTP_400_BAD_REQUEST
            )
        try:
            with transaction.atomic():
                for prop in landlord.properties.all():
                    prop.delete()
                landlord.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except ProtectedError:
            return Response(
                {"detail": "No se puede eliminar este propietario porque tiene propiedades o contratos asociados."},
                status=status.HTTP_400_BAD_REQUEST
            )

class TenantViewSet(OrganizationScopedMixin, TypedPersonMixin, viewsets.ModelViewSet):
    person_type = PersonType.TENANT
    queryset = (Person.objects.filter(type=PersonType.TENANT).select_related('bank', 'bank_account_type', 'created_by', 'updated_by')
                .prefetch_related(TENANT_ACTIVE_RENTALS)
                .annotate(rentals_total=_count(Rental.objects.filter(tenant=OuterRef('pk')), 'tenant'))
                .order_by(*PERSON_ORDERING))
    serializer_class = PersonSerializer
    filterset_class = PersonFilter
    filter_backends = [OrganizationFilterBackend, PersonSearchFilter]
    search_fields = PERSON_SEARCH_FIELDS

    def destroy(self, request, *args, **kwargs):
        tenant = self.get_object()
        active_rentals = tenant.rentals.filter(active=True)
        if active_rentals.exists():
            prop_names = ", ".join([f"{r.property.street_name} #{r.property.num1}" for r in active_rentals[:2]])
            return Response(
                {"detail": f"No se puede eliminar este arrendatario porque tiene contratos ACTIVOS vigentes en: {prop_names}. Finalice o elimine los contratos primero."},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            with transaction.atomic():
                # Clean up inactive/finalized rental contracts and their payments
                for rental in tenant.rentals.all():
                    rental.delete()
                tenant.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except ProtectedError:
            return Response(
                {"detail": "No se puede eliminar este arrendatario porque tiene contratos con pagos registrados u otros registros protegidos asociados."},
                status=status.HTTP_400_BAD_REQUEST
            )

