"""
Conciliación por cartola (RF07): la cartola subida, sus abonos y las cuotas que cada abono pagó.

- BankStatement: el archivo (cuenta para el almacenamiento del plan) y lo que se omitió al leerlo.
- BankMovement: un abono. Queda `open` (por conciliar: con sugerencias o sin coincidencia, según las
  cuotas pendientes de ese momento, services.OpenMatches), `reconciled` o `discarded`.
- ReconciledPayment: una cuota pagada por un movimiento. Una cuota la paga a lo más un movimiento.

Los tres tienen la corredora desnormalizada y la RLS de PostgreSQL (organizations/rls.py).
"""
import os
import uuid

from django.conf import settings
from django.db import models

from core.fields import EncryptedCharField
from core.models_base import PublicIdModel, TimeStampedModel
from core.storage import encrypted_storage
from organizations.models import _file_size, inherit_organization


def statement_path(instance, filename):
    """Nombre al azar: el archivo no lleva el nombre original (que puede traer datos de la cuenta)."""
    extension = os.path.splitext(filename or '')[1].lower()
    return f'statements/{uuid.uuid4().hex}{extension}'


def organization_fk(related_name):
    return models.ForeignKey('organizations.Organization', on_delete=models.PROTECT, related_name=related_name)


class BankStatement(PublicIdModel, TimeStampedModel):
    organization = organization_fk('bank_statements')
    # La cartola del banco, cifrada en el disco (RNF01, core/storage.py).
    file = models.FileField(upload_to=statement_path, storage=encrypted_storage)
    original_name = models.CharField(max_length=255)
    # Tamaño del archivo en bytes: cuenta para el límite de almacenamiento del plan.
    file_size = models.PositiveBigIntegerField(default=0, editable=False)
    first_date = models.DateField(null=True, blank=True)
    last_date = models.DateField(null=True, blank=True)
    movements_count = models.PositiveIntegerField(default=0)
    debits_skipped = models.PositiveIntegerField(default=0)
    duplicates_skipped = models.PositiveIntegerField(default=0)
    # Filas que no se pudieron leer: [{"row": 12, "message": "…"}], las primeras parsing.MAX_REPORTED_ERRORS.
    row_errors = models.JSONField(default=list, blank=True)
    row_errors_count = models.PositiveIntegerField(default=0)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='bank_statements_created',
                                   on_delete=models.SET_NULL, null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=['organization', 'created_at'], name='statement_org_created_idx')]

    def save(self, *args, **kwargs):
        self.file_size = _file_size(self.file)
        super().save(*args, **kwargs)

    def __str__(self):
        return f'Cartola {self.original_name}'


class MovementStatus(models.TextChoices):
    OPEN = 'open', 'Por conciliar'
    RECONCILED = 'reconciled', 'Conciliado'
    DISCARDED = 'discarded', 'Descartado'


class MatchRule(models.TextChoices):
    CODE = 'code', 'Código de pago'
    RUT = 'rut', 'RUT del arrendatario'
    AMOUNT = 'amount', 'Monto y fecha'
    MANUAL = 'manual', 'Asignado a mano'


class BankMovement(PublicIdModel, TimeStampedModel):
    organization = organization_fk('bank_movements')
    statement = models.ForeignKey(BankStatement, on_delete=models.CASCADE, related_name='movements')
    row = models.PositiveIntegerField()
    date = models.DateField(db_index=True)
    amount = models.PositiveIntegerField()
    # Datos bancarios del abono, cifrados en reposo (RNF01, core/fields.py).
    description = EncryptedCharField(max_length=500, blank=True)
    rut = EncryptedCharField(max_length=12, blank=True)
    reference = EncryptedCharField(max_length=100, blank=True)
    # Huella del abono (fecha, monto, RUT, referencia, glosa y cuántas veces se repite en su cartola): el mismo
    # abono en otra cartola, o la misma cartola subida dos veces, no se importa de nuevo.
    fingerprint = models.CharField(max_length=64)
    status = models.CharField(max_length=12, choices=MovementStatus.choices, default=MovementStatus.OPEN)
    rule = models.CharField(max_length=8, choices=MatchRule.choices, blank=True)
    reconciled_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='bank_movements_reconciled',
                                      on_delete=models.SET_NULL, null=True, blank=True)
    reconciled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['organization', 'fingerprint'], name='movement_unique_per_org')]
        indexes = [models.Index(fields=['organization', 'status'], name='movement_org_status_idx')]

    def save(self, *args, **kwargs):
        inherit_organization(self, 'statement')
        super().save(*args, **kwargs)

    def __str__(self):
        return f'Abono {self.date} ${self.amount}'


class ReconciledPayment(TimeStampedModel):
    organization = organization_fk('reconciled_payments')
    movement = models.ForeignKey(BankMovement, on_delete=models.CASCADE, related_name='links')
    payment = models.OneToOneField('properties.Payment', on_delete=models.PROTECT, related_name='reconciliation')

    def save(self, *args, **kwargs):
        inherit_organization(self, 'movement', 'payment')
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.movement} → {self.payment}'
