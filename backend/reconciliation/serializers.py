from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from core.public_ids import public_id
from organizations.scoping import OrganizationScopedSerializer
from properties.refs import person_ref, property_ref

from .codes import payment_code
from .models import BankMovement, BankStatement, MatchRule

STATUSES = ('suggested', 'unmatched', 'reconciled', 'discarded')


def installment_ref(payment, amount=None, late_fee=None):
    """Una cuota con lo necesario para reconocerla: vencimiento, monto (o lo que se espera de ella en el día
    del abono), arrendatario, propiedad y código."""
    rental = payment.rental
    return {
        'id': public_id(payment),
        'due_date': payment.due_date.isoformat(),
        'amount': payment.amount if amount is None else amount,
        'late_fee': payment.late_fee if late_fee is None else late_fee,
        'payment_date': payment.payment_date.isoformat() if payment.payment_date else None,
        'rental': {'id': public_id(rental), 'payment_code': payment_code(rental)},
        'tenant': person_ref(rental.tenant),
        'property': property_ref(rental.property),
    }


def _user_name(user):
    return (user.get_full_name() or user.email) if user else ''


def _matches(serializer):
    view = serializer.context.get('view')
    return view.matches() if view is not None else None


# Formas de las respuestas anidadas, para la documentación de la API (OpenAPI).
class _RefDoc(serializers.Serializer):
    id = serializers.UUIDField()
    full_name = serializers.CharField()


class _PropertyDoc(serializers.Serializer):
    id = serializers.UUIDField()
    address = serializers.CharField()
    unit = serializers.CharField()
    town = serializers.CharField()


class _RentalDoc(serializers.Serializer):
    id = serializers.UUIDField()
    payment_code = serializers.CharField()


class InstallmentRefSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    due_date = serializers.DateField()
    amount = serializers.IntegerField()
    late_fee = serializers.IntegerField(help_text='Multa por atraso que incluye el abono.')
    payment_date = serializers.DateField(allow_null=True)
    rental = _RentalDoc()
    tenant = _RefDoc()
    property = _PropertyDoc()


class SuggestionSerializer(serializers.Serializer):
    rule = serializers.ChoiceField(choices=MatchRule.choices)
    total = serializers.IntegerField()
    installments = InstallmentRefSerializer(many=True)


class StatementCountsSerializer(serializers.Serializer):
    suggested = serializers.IntegerField()
    unmatched = serializers.IntegerField()
    reconciled = serializers.IntegerField()
    discarded = serializers.IntegerField()
    exact = serializers.IntegerField()


class BankStatementSerializer(OrganizationScopedSerializer):
    created_by_name = serializers.SerializerMethodField()
    counts = serializers.SerializerMethodField()

    class Meta:
        model = BankStatement
        fields = ('id', 'original_name', 'file', 'file_size', 'first_date', 'last_date', 'movements_count',
                  'debits_skipped', 'duplicates_skipped', 'row_errors', 'row_errors_count', 'created_at',
                  'created_by', 'created_by_name', 'counts')
        read_only_fields = fields

    def get_created_by_name(self, obj) -> str:
        return _user_name(obj.created_by)

    @extend_schema_field(StatementCountsSerializer)
    def get_counts(self, obj):
        matches = _matches(self)
        live = matches.counts(obj.pk) if matches is not None else {'suggested': 0, 'unmatched': 0, 'exact': 0}
        return {**live, 'reconciled': getattr(obj, 'reconciled_count', 0),
                'discarded': getattr(obj, 'discarded_count', 0)}


class StatementUploadSerializer(serializers.Serializer):
    file = serializers.FileField(help_text='Cartola o transferencias recibidas, .csv, .xlsx o .pdf con texto.')


class BankMovementSerializer(OrganizationScopedSerializer):
    status = serializers.SerializerMethodField()
    exact = serializers.SerializerMethodField()
    suggestions = serializers.SerializerMethodField()
    payments = serializers.SerializerMethodField()
    reconciled_by_name = serializers.SerializerMethodField()

    class Meta:
        model = BankMovement
        fields = ('id', 'statement', 'row', 'date', 'amount', 'description', 'rut', 'reference', 'status', 'rule',
                  'exact', 'suggestions', 'payments', 'reconciled_at', 'reconciled_by_name')
        read_only_fields = fields

    @extend_schema_field(serializers.ChoiceField(choices=STATUSES))
    def get_status(self, obj):
        matches = _matches(self)
        return matches.status_of(obj) if matches is not None else obj.status

    def get_exact(self, obj) -> bool:
        matches = _matches(self)
        return bool(matches is not None and matches.is_exact(obj))

    @extend_schema_field(SuggestionSerializer(many=True))
    def get_suggestions(self, obj):
        matches = _matches(self)
        if matches is None:
            return []
        return [{'rule': option.rule, 'total': option.total,
                 'installments': [installment_ref(p, matches.expected(p, obj.date),
                                                  matches.fee(p, obj.date) if option.with_fees else 0)
                                  for p in (matches.payments[key] for key in option.installments)]}
                for option in matches.options_for(obj)]

    @extend_schema_field(InstallmentRefSerializer(many=True))
    def get_payments(self, obj):
        """Las cuotas que pagó (conciliado)."""
        return [installment_ref(link.payment) for link in obj.links.all()]

    def get_reconciled_by_name(self, obj) -> str:
        return _user_name(obj.reconciled_by)


class ConfirmSerializer(serializers.Serializer):
    payments = serializers.ListField(
        child=serializers.UUIDField(), required=False, allow_empty=False,
        help_text='Cuotas que paga el abono. Sin este campo se confirma su única sugerencia.')
