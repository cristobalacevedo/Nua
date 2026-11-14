from django.db.models import ProtectedError
from django.db.models.signals import post_delete, pre_delete
from django.dispatch import receiver

from .models import Expense, Payment, PropertyImage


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


@receiver(post_delete, sender=Expense)
@receiver(post_delete, sender=PropertyImage)
def delete_uploaded_file(sender, instance, **kwargs):
    """
    Al eliminar un gasto o una foto se borra también su archivo (boleta o imagen), para no dejar
    archivos huérfanos en media/. Va en post_delete: solo si el borrado de la fila se concretó.
    """
    if getattr(instance, "defer_file_deletion", False):
        return  # quien borra se encarga del archivo al confirmar la transacción (organizations/retention.py)
    field = instance.invoice_image if sender is Expense else instance.image
    if field:
        field.delete(save=False)
