from django.db.models import ProtectedError
from django.db.models.signals import post_delete, pre_delete
from django.dispatch import receiver

from .models import Payment, PropertyImage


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


@receiver(post_delete, sender=PropertyImage)
def delete_uploaded_file(sender, instance, **kwargs):
    """
    Al eliminar una foto se borra también su archivo, para no dejar archivos huérfanos en media/. Va en
    post_delete: solo si el borrado de la fila se concretó. La boleta de un gasto eliminado se conserva con él
    (eliminación lógica, core/soft_delete.py) hasta la retención.
    """
    if getattr(instance, "defer_file_deletion", False):
        return  # quien borra se encarga del archivo al confirmar la transacción (organizations/retention.py)
    if instance.image:
        instance.image.delete(save=False)
