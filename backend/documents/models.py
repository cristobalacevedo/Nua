"""
Comprobantes de pago y liquidaciones a propietarios (RF08): documentos emitidos que no cambian.

`IssuedDocument` guarda la foto de lo que decía al emitirse (`content`, cifrada: lleva nombres y RUT) y su huella
SHA-256. El PDF se arma siempre desde esa foto (pdf.py), así que un comprobante de hace un año sale igual aunque
la propiedad haya cambiado de dueño o de dirección. Un documento no se corrige: se anula (`DocumentVoid`, con su
motivo) y se emite otro con otro número.

Las tres tablas solo crecen: `save()` rechaza cambios, no hay `delete()` y, en la base, el rol de la app no
tiene UPDATE ni DELETE (migrations/0002). Por eso no llevan `updated_at` ni historial: ellas son el historial.
"""
from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from core.fields import EncryptedJSONField
from core.models_base import PublicIdModel
from properties.models import organization_fk

IMMUTABLE_MESSAGE = 'Los documentos emitidos no se modifican ni se borran: se anulan.'


class AppendOnlyQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise PermissionError(IMMUTABLE_MESSAGE)

    def delete(self):
        raise PermissionError(IMMUTABLE_MESSAGE)

    def hard_delete(self):
        """Borra de verdad: solo los datos de los e2e (manage.py e2e_setup), con el dueño de las tablas."""
        return super().delete()


class AppendOnlyModel(models.Model):
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    objects = AppendOnlyQuerySet.as_manager()

    class Meta:
        abstract = True

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise PermissionError(IMMUTABLE_MESSAGE)
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise PermissionError(IMMUTABLE_MESSAGE)


class DocumentKind(models.TextChoices):
    RECEIPT = 'receipt', 'Comprobante de pago'
    SETTLEMENT = 'settlement', 'Liquidación al propietario'


CODE_PREFIX = {DocumentKind.RECEIPT: 'C', DocumentKind.SETTLEMENT: 'L'}


class IssuedDocument(PublicIdModel, AppendOnlyModel):
    organization = organization_fk('issued_documents')
    kind = models.CharField(max_length=12, choices=DocumentKind.choices)
    # Correlativo por corredora y tipo, sin saltos: C-000001, L-000001.
    number = models.PositiveIntegerField()
    # De qué es: la cuota pagada (comprobante) o el propietario y el mes (liquidación). Quedan nulos si la
    # retención borra el registro; el contenido no depende de ellos.
    payment = models.ForeignKey('properties.Payment', on_delete=models.SET_NULL, null=True, blank=True,
                                related_name='documents')
    landlord = models.ForeignKey('people.Person', on_delete=models.SET_NULL, null=True, blank=True,
                                 related_name='settlements')
    month = models.DateField(null=True, blank=True)  # primer día del mes liquidado
    total = models.IntegerField()  # pesos; una liquidación puede quedar en contra del propietario
    content = EncryptedJSONField()
    content_hash = models.CharField(max_length=64)
    issued_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
                                  related_name='documents_issued')

    class Meta:
        ordering = ('-created_at', '-id')
        constraints = [
            models.UniqueConstraint(fields=['organization', 'kind', 'number'], name='documento_numero_unico'),
            models.CheckConstraint(name='documento_por_tipo',
                                   condition=Q(kind='receipt', month__isnull=True) | Q(kind='settlement', month__isnull=False)),
        ]
        indexes = [models.Index(fields=['organization', 'kind', '-created_at'], name='documento_org_tipo_idx')]

    @property
    def code(self):
        return f'{CODE_PREFIX[self.kind]}-{self.number:06d}'

    @property
    def void_or_none(self):
        return getattr(self, 'void', None)

    def __str__(self):
        return f'{self.get_kind_display()} {self.code}'


class DocumentItem(AppendOnlyModel):
    """Una cuota o un gasto que ya entró en una liquidación: mientras esté vigente, no entra en otra ni cambia."""
    organization = organization_fk('document_items')
    document = models.ForeignKey(IssuedDocument, on_delete=models.CASCADE, related_name='items')
    payment = models.ForeignKey('properties.Payment', on_delete=models.SET_NULL, null=True, blank=True,
                                related_name='settlement_items')
    expense = models.ForeignKey('properties.Expense', on_delete=models.SET_NULL, null=True, blank=True,
                                related_name='settlement_items')


class DocumentVoid(AppendOnlyModel):
    organization = organization_fk('document_voids')
    document = models.OneToOneField(IssuedDocument, on_delete=models.CASCADE, related_name='void')
    reason = models.CharField(max_length=255)
    voided_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
                                  related_name='documents_voided')
