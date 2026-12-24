from rest_framework import serializers

from core.public_ids import PublicIdRelatedField
from organizations.scoping import OrganizationScopedSerializer
from people.models import Person, PersonType

from .models import IssuedDocument
from .pdf import is_intact


def _name(user):
    return (user.get_full_name() or user.email) if user else ''


class VoidSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255)
    created_at = serializers.DateTimeField()
    by = serializers.CharField()


class IssuedDocumentSerializer(OrganizationScopedSerializer):
    code = serializers.CharField(read_only=True)
    month = serializers.SerializerMethodField()
    issued_by_name = serializers.SerializerMethodField()
    void = serializers.SerializerMethodField()
    # Que el contenido guardado sigue siendo el que se emitió (su SHA-256 es content_hash).
    intact = serializers.SerializerMethodField()

    class Meta:
        model = IssuedDocument
        fields = ('id', 'kind', 'number', 'code', 'payment', 'landlord', 'month', 'total', 'created_at',
                  'issued_by_name', 'void', 'content_hash', 'intact')
        read_only_fields = fields

    def get_month(self, obj) -> str | None:
        return obj.month.strftime('%Y-%m') if obj.month else None

    def get_issued_by_name(self, obj) -> str:
        return _name(obj.issued_by)

    def get_void(self, obj) -> VoidSerializer(allow_null=True):
        void = obj.void_or_none
        return None if void is None else {'reason': void.reason, 'created_at': void.created_at,
                                          'by': _name(void.voided_by)}

    def get_intact(self, obj) -> bool:
        return is_intact(obj)


class SettlementRequestSerializer(serializers.Serializer):
    """A quién y de qué mes. La persona se busca entre los propietarios de la corredora."""
    landlord = PublicIdRelatedField(queryset=Person.objects.filter(type=PersonType.LANDLORD))
    month = serializers.DateField(input_formats=['%Y-%m'], format='%Y-%m', help_text='AAAA-MM')

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        scope = self.context.get('scope')
        if scope is not None:
            field = self.fields['landlord']
            field.queryset = scope(field.queryset).select_related('bank', 'bank_account_type', 'organization__town')


class VoidRequestSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=255, error_messages={'blank': 'Escribe por qué se anula.',
                                                                    'required': 'Escribe por qué se anula.'})
