"""
API de la conciliación por cartola (RF07).

- `/api/bank-statements/`: subir (multipart `file`), listar, ver y eliminar cartolas (una con abonos
  conciliados no se elimina); `confirm-exact/` confirma de una vez las sugerencias por código o RUT.
- `/api/bank-movements/?statement=&status=`: los abonos, con su estado y sugerencias en vivo;
  `confirm/` (la única sugerencia o las cuotas de `payments`), `discard/`, `restore/` y `undo/`.

Una cartola es de toda la corredora: la usan quienes ven toda la cartera (un Corredor con "solo las
propias" recibe 403). El Invitado solo lee y una cuenta suspendida, también.
"""
from django.db.models import Count, Prefetch, Q
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from organizations.policies import ORGANIZATION_PERMISSIONS
from organizations.scoping import OrganizationScopedMixin, organization_id_of, sees_all_properties

from . import services
from .models import BankMovement, BankStatement, MovementStatus, ReconciledPayment
from .parsing import StatementError
from .serializers import (
    STATUSES, BankMovementSerializer, BankStatementSerializer, ConfirmSerializer, StatementUploadSerializer,
)


class SeesWholePortfolio(BasePermission):
    message = ("La conciliación abarca toda la cartera de la corredora y tu cuenta ve solo las propiedades "
               "a tu cargo.")

    def has_permission(self, request, view):
        return sees_all_properties(request.user)


class ReconciliationMixin(OrganizationScopedMixin):
    permission_classes = [*ORGANIZATION_PERMISSIONS, SeesWholePortfolio]

    def matches(self):
        """Las sugerencias de la corredora, calculadas una vez por petición."""
        if getattr(self, '_matches', None) is None:
            self._matches = services.OpenMatches(organization_id_of(self.request))
        return self._matches

    def reset_matches(self):
        self._matches = None

    @staticmethod
    def error(exc):
        code = status.HTTP_409_CONFLICT if exc.conflict else status.HTTP_400_BAD_REQUEST
        return Response({'detail': exc.message}, status=code)


class BankStatementViewSet(ReconciliationMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                           mixins.DestroyModelMixin, viewsets.GenericViewSet):
    queryset = (BankStatement.objects.select_related('created_by')
                .annotate(reconciled_count=Count('movements', filter=Q(movements__status=MovementStatus.RECONCILED)),
                          discarded_count=Count('movements', filter=Q(movements__status=MovementStatus.DISCARDED)))
                .order_by('-created_at', '-id'))
    serializer_class = BankStatementSerializer

    @extend_schema(request={'multipart/form-data': StatementUploadSerializer}, responses={201: BankStatementSerializer})
    def create(self, request, *args, **kwargs):
        upload = request.FILES.get('file')
        if upload is None:
            raise ValidationError({'file': ['Adjunta la cartola (.csv o .xlsx).']})
        try:
            statement = services.import_statement(request.user.organization, request.user, upload,
                                                  timezone.localdate())
        except StatementError as exc:
            raise ValidationError({'file': [str(exc)]})
        statement = self.get_queryset().get(pk=statement.pk)
        return Response(self.get_serializer(statement).data, status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance):
        if instance.movements.filter(status=MovementStatus.RECONCILED).exists():
            raise ValidationError({'detail': 'La cartola tiene abonos conciliados: deshaz esas conciliaciones antes '
                                             'de eliminarla.'})
        instance.delete()

    @extend_schema(request=None, responses=inline_serializer('ConfirmExactResult', {
        'confirmed': serializers.IntegerField()}))
    @action(detail=True, methods=['post'], url_path='confirm-exact')
    def confirm_exact(self, request, **kwargs):
        try:
            confirmed = services.confirm_exact(self.get_object(), request.user)
        except services.ReconciliationError as exc:  # pragma: no cover - las exactas no fallan salvo carrera
            return self.error(exc)
        return Response({'confirmed': confirmed})


@extend_schema(parameters=[
    OpenApiParameter('status', str, enum=STATUSES, description='Estado del abono (las sugerencias son en vivo).'),
])
class BankMovementViewSet(ReconciliationMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                          viewsets.GenericViewSet):
    queryset = (BankMovement.objects.select_related('statement', 'reconciled_by')
                .prefetch_related(Prefetch('links', queryset=ReconciledPayment.objects.select_related(
                    'payment__rental__tenant', 'payment__rental__property__town').order_by('payment__due_date')))
                .order_by('date', 'row', 'id'))
    serializer_class = BankMovementSerializer
    filterset_fields = {'statement': ['exact']}

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        wanted = request.query_params.get('status')
        if wanted:
            if wanted not in STATUSES:
                raise ValidationError({'status': [f'Elige uno de: {", ".join(STATUSES)}.']})
            if wanted in (MovementStatus.RECONCILED, MovementStatus.DISCARDED):
                queryset = queryset.filter(status=wanted)
            else:
                matches = self.matches()
                queryset = [m for m in queryset.filter(status=MovementStatus.OPEN) if matches.status_of(m) == wanted]
        page = self.paginate_queryset(queryset)
        return self.get_paginated_response(self.get_serializer(page, many=True).data)

    def respond(self, movement):
        self.reset_matches()
        return Response(self.get_serializer(self.get_queryset().get(pk=movement.pk)).data)

    @extend_schema(request=ConfirmSerializer, responses=BankMovementSerializer)
    @action(detail=True, methods=['post'])
    def confirm(self, request, **kwargs):
        """Registra el pago de su única sugerencia o de las cuotas de `payments` (asignar a mano)."""
        movement = self.get_object()
        body = ConfirmSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        keys = None
        if 'payments' in body.validated_data:
            by_public_id = {p.public_id: pk for pk, p in self.matches().payments.items()}
            keys = [by_public_id.get(value, 0) for value in body.validated_data['payments']]
        try:
            services.confirm(movement, request.user, payment_ids=keys, matches=self.matches())
        except services.ReconciliationError as exc:
            return self.error(exc)
        return self.respond(movement)

    @extend_schema(request=None, responses=BankMovementSerializer)
    @action(detail=True, methods=['post'])
    def discard(self, request, **kwargs):
        """No es el pago de una cuota (otro ingreso de la cuenta): queda fuera de la conciliación."""
        return self._run(services.discard)

    @extend_schema(request=None, responses=BankMovementSerializer)
    @action(detail=True, methods=['post'])
    def restore(self, request, **kwargs):
        """Vuelve un abono descartado a "por conciliar"."""
        return self._run(services.restore)

    @extend_schema(request=None, responses=BankMovementSerializer)
    @action(detail=True, methods=['post'])
    def undo(self, request, **kwargs):
        """Anula el registro de las cuotas que pagó el abono y lo deja por conciliar."""
        return self._run(services.undo)

    def _run(self, operation):
        movement = self.get_object()
        try:
            operation(movement)
        except services.ReconciliationError as exc:
            return self.error(exc)
        return self.respond(movement)
