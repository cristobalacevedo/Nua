from rest_framework import viewsets
from .models import Person
from .serializers import PersonSerializer

class PersonViewSet(viewsets.ModelViewSet):
    queryset = Person.objects.all().select_related('bank', 'bank_account_type')
    serializer_class = PersonSerializer
    filterset_fields = ['rut', 'email']

class LandlordViewSet(viewsets.ModelViewSet):
    queryset = Person.objects.filter(type='landlord').select_related('bank', 'bank_account_type')
    serializer_class = PersonSerializer
    filterset_fields = ['rut', 'email']

class TenantViewSet(viewsets.ModelViewSet):
    queryset = Person.objects.filter(type='tenant').select_related('bank', 'bank_account_type').prefetch_related('rentals', 'rentals__payments')
    serializer_class = PersonSerializer
    filterset_fields = ['rut', 'email']
