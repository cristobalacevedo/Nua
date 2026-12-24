"""
Qué cuotas ya se avisaron (RF12): una vez por cuota y tipo de aviso, aunque la tarea diaria corra de nuevo.

Es un registro que solo crece, como los documentos emitidos (documents/models.py): sirve de respaldo de que el
recordatorio se envió, a quién y cuándo, y la historia del contrato lo muestra.
"""
from django.db import models

from core.fields import EncryptedEmailField
from documents.models import AppendOnlyModel
from properties.models import organization_fk


class NoticeKind(models.TextChoices):
    DUE_SOON = 'due_soon', 'Vencimiento próximo'
    OVERDUE = 'overdue', 'Cuota atrasada'


class Notice(AppendOnlyModel):
    organization = organization_fk('notices')
    kind = models.CharField(max_length=10, choices=NoticeKind.choices)
    payment = models.ForeignKey('properties.Payment', on_delete=models.CASCADE, related_name='notices')
    # A quién se le escribió. Vacío: solo quedó el aviso dentro de Nua (la corredora no usa ese correo).
    recipient = EncryptedEmailField(blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['payment', 'kind'], name='aviso_unico_por_cuota')]
