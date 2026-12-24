from rest_framework import viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.serializers import DateField
from django.db.models import Count
from django.utils import timezone
from .models import Country, Region, Town, Bank, BankAccountType, Notification
from .serializers import (
    CountrySerializer, RegionSerializer, TownSerializer,
    BankSerializer, BankAccountTypeSerializer, NotificationSerializer
)
from .public_ids import PublicIdLookupMixin
from .viewsets import GlobalCatalogViewSet
from .uf_utils import get_uf_quote, get_uf_values

class CountryViewSet(GlobalCatalogViewSet):
    queryset = Country.objects.all()
    serializer_class = CountrySerializer
    protected_error_message = "No se puede eliminar el país porque tiene regiones asociadas."

class RegionViewSet(GlobalCatalogViewSet):
    queryset = Region.objects.annotate(towns_count=Count('towns')).order_by('id')
    serializer_class = RegionSerializer
    filterset_fields = ['country']
    protected_error_message = "No se puede eliminar la región porque tiene comunas asociadas."

class TownViewSet(GlobalCatalogViewSet):
    queryset = Town.objects.all()
    serializer_class = TownSerializer
    filterset_fields = ['region']
    protected_error_message = "No se puede eliminar la comuna porque tiene propiedades asociadas."

class BankViewSet(GlobalCatalogViewSet):
    queryset = Bank.objects.all()
    serializer_class = BankSerializer
    protected_error_message = "No se puede eliminar el banco porque hay personas que lo usan."

class BankAccountTypeViewSet(GlobalCatalogViewSet):
    queryset = BankAccountType.objects.all()
    serializer_class = BankAccountTypeSerializer
    protected_error_message = "No se puede eliminar el tipo de cuenta porque hay personas que lo usan."

class NotificationViewSet(PublicIdLookupMixin, viewsets.ModelViewSet):
    serializer_class = NotificationSerializer
    pagination_class = None

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return Notification.objects.none()
        return Notification.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        # El destinatario siempre es quien hace la petición: un usuario no puede
        # crear notificaciones en la bandeja de otro.
        serializer.save(user=self.request.user)

    @action(detail=True, methods=['post'])
    def mark_read(self, request, **kwargs):
        notification = self.get_object()
        notification.is_read = True
        notification.save()
        return Response({'status': 'read'})

    @action(detail=False, methods=['post'])
    def mark_all_read(self, request):
        self.get_queryset().update(is_read=True)
        return Response({'status': 'all read'})

@api_view(['GET'])
@permission_classes([AllowAny])
def health_check(request):
    """
    Public health check endpoint for uptime monitoring and frontend connectivity verification.
    """
    return Response({'status': 'ok'})


@api_view(['GET'])
def uf_value(request):
    """
    Valor de la UF de hoy (en la zona del usuario), de las fuentes públicas con caché diaria y guardado
    en la base de datos. Si ninguna fuente responde, entrega el último valor guardado con `stale` en
    true y `value_date` = el día de ese valor. `value` es null solo si nunca se obtuvo una UF.
    Lo usa la cabecera del frontend.

    Con ?date=AAAA-MM-DD (hoy o antes) entrega la UF exacta de ese día, o null si no se pudo obtener: el
    monto de una cuota en UF que se pagó antes de vencer.
    """
    today = timezone.localdate()
    if 'date' in request.query_params:
        day = DateField().run_validation(request.query_params['date'])
        if day > today:
            raise ValidationError({'date': 'La UF de un día futuro no está disponible.'})
        value = get_uf_values([day]).get(day)
        return Response({'date': day.isoformat(), 'value': float(value) if value is not None else None,
                         'value_date': day.isoformat() if value is not None else None, 'stale': False})
    quote = get_uf_quote(today)
    return Response({'date': today.isoformat(), 'value': quote['value'],
                     'value_date': quote['date'], 'stale': quote['stale']})
