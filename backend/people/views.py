from rest_framework import viewsets, status
from rest_framework.response import Response
from django.db import transaction
from django.db.models import ProtectedError
from core.viewsets import ProtectedDestroyMixin
from .filters import PersonFilter
from .models import Person, PersonType
from .serializers import PersonSerializer

# Orden alfabético de directorio, con id como desempate: la paginación necesita un orden
# total para que una persona no aparezca en dos páginas ni se pierda entre ellas.
PERSON_ORDERING = ('surname', 'name', 'id')


class TypedPersonMixin:
    """Fija el tipo de persona del endpoint: /api/landlords/ no puede crear arrendatarios."""

    person_type = None

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context['person_type'] = self.person_type
        return context


class PersonViewSet(ProtectedDestroyMixin, viewsets.ModelViewSet):
    queryset = Person.objects.all().select_related('bank', 'bank_account_type').order_by(*PERSON_ORDERING)
    serializer_class = PersonSerializer
    filterset_class = PersonFilter
    protected_error_message = "No se puede eliminar esta persona porque tiene propiedades o contratos asociados."

class LandlordViewSet(TypedPersonMixin, viewsets.ModelViewSet):
    person_type = PersonType.LANDLORD
    queryset = Person.objects.filter(type=PersonType.LANDLORD).select_related('bank', 'bank_account_type').order_by(*PERSON_ORDERING)
    serializer_class = PersonSerializer
    filterset_class = PersonFilter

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

class TenantViewSet(TypedPersonMixin, viewsets.ModelViewSet):
    person_type = PersonType.TENANT
    queryset = (Person.objects.filter(type=PersonType.TENANT).select_related('bank', 'bank_account_type')
                .prefetch_related('rentals', 'rentals__payments').order_by(*PERSON_ORDERING))
    serializer_class = PersonSerializer
    filterset_class = PersonFilter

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

