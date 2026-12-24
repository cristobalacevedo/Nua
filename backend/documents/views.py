"""
API de los documentos emitidos (RF08).

- `/api/documents/?kind=&landlord=&payment=`: lista y detalle; `pdf/` descarga y `void/` anula una liquidación
  (con motivo). No hay editar ni eliminar.
- `POST /api/documents/` `{landlord, month}` emite la liquidación de un mes; `preview/` muestra cómo quedaría.
- El comprobante de una cuota se pide en `/api/payments/{id}/receipt/` (properties/views.py), así lo ve quien
  ve la cuota.

Una liquidación reúne todas las propiedades del propietario: la usan quienes ven toda la cartera.
"""
from django.http import HttpResponse
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from organizations.policies import ORGANIZATION_PERMISSIONS
from organizations.scoping import OrganizationScopedMixin, SeesWholePortfolio

from . import services
from .models import DocumentKind, IssuedDocument
from .pdf import render
from .serializers import IssuedDocumentSerializer, SettlementRequestSerializer, VoidRequestSerializer

PDF_RESPONSE = {(200, 'application/pdf'): OpenApiTypes.BINARY}


def pdf_response(document):
    name = 'comprobante' if document.kind == DocumentKind.RECEIPT else 'liquidacion'
    response = HttpResponse(render(document), content_type='application/pdf')
    response['Content-Disposition'] = f'attachment; filename="{name}-{document.code}.pdf"'
    response['Cache-Control'] = 'private, no-store'
    return response


class DocumentViewSet(OrganizationScopedMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                      viewsets.GenericViewSet):
    permission_classes = [*ORGANIZATION_PERMISSIONS, SeesWholePortfolio]
    queryset = IssuedDocument.objects.select_related('organization', 'payment', 'landlord', 'issued_by', 'void__voided_by')
    serializer_class = IssuedDocumentSerializer
    filterset_fields = {'kind': ['exact'], 'landlord': ['exact'], 'payment': ['exact']}

    def _request(self, data):
        serializer = SettlementRequestSerializer(data=data, context={**self.get_serializer_context(),
                                                                     'scope': self.scope})
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data['landlord'], serializer.validated_data['month']

    @extend_schema(request=SettlementRequestSerializer, responses={201: IssuedDocumentSerializer})
    def create(self, request, *args, **kwargs):
        landlord, month = self._request(request.data)
        try:
            document = services.issue_settlement(landlord, month, request.user, timezone.localdate())
        except services.DocumentError as exc:
            raise ValidationError({'detail': exc.message})
        return Response(self.get_serializer(document).data, status=status.HTTP_201_CREATED)

    @extend_schema(parameters=[OpenApiParameter('landlord', OpenApiTypes.UUID, required=True),
                               OpenApiParameter('month', str, required=True, description='AAAA-MM')],
                   responses=OpenApiTypes.OBJECT)
    @action(detail=False, methods=['get'], pagination_class=None, filterset_fields=None)
    def preview(self, request):
        """La liquidación como quedaría si se emitiera ahora, y por qué no se puede si es el caso."""
        landlord, month = self._request(request.query_params)
        blocked = None
        try:
            services.check_month(landlord, month, timezone.localdate())
        except services.DocumentError as exc:
            blocked = exc.message
        return Response({**services.preview_settlement(landlord, month), 'blocked': blocked})

    @extend_schema(responses=PDF_RESPONSE)
    @action(detail=True, methods=['get'])
    def pdf(self, request, **kwargs):
        return pdf_response(self.get_object())

    @extend_schema(request=VoidRequestSerializer, responses=IssuedDocumentSerializer)
    @action(detail=True, methods=['post'])
    def void(self, request, **kwargs):
        """Anula una liquidación: sus cuotas y gastos quedan libres para liquidarse de nuevo."""
        document = self.get_object()
        if document.kind != DocumentKind.SETTLEMENT:
            raise ValidationError({'detail': 'Un comprobante se anula al anular el registro de su pago.'})
        body = VoidRequestSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        try:
            services.void(document, request.user, body.validated_data['reason'])
        except services.DocumentError as exc:
            raise ValidationError({'detail': exc.message})
        return Response(self.get_serializer(self.get_queryset().get(pk=document.pk)).data)
