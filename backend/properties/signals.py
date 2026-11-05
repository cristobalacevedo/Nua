from django.db.models import ProtectedError
from django.db.models.signals import pre_delete
from django.dispatch import receiver

from .models import Payment


@receiver(pre_delete, sender=Payment)
def prevent_deleting_collected_payments(sender, instance, **kwargs):
    """
    Un pago ya cobrado es parte del historial financiero y no se puede borrar,
    ni directamente ni en cascada al borrar su contrato o su arrendatario.
    Django envía pre_delete dentro de la transacción del borrado, así que la
    excepción revierte la operación completa. Las vistas convierten ProtectedError en 400.
    """
    if instance.payment_date is not None:
        raise ProtectedError(
            "No se puede eliminar un pago que ya fue registrado como cobrado.",
            {instance},
        )
