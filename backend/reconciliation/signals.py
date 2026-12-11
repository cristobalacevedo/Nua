from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from properties.models import Payment

from .models import BankStatement


@receiver(post_save, sender=Payment)
def release_voided_payment(sender, instance, created, **kwargs):
    """Al anular a mano el registro de una cuota conciliada, su abono vuelve a "por conciliar"."""
    from .services import release_payment, releasing

    if created or instance.payment_date is not None or releasing.get():
        return
    release_payment(instance)


@receiver(post_delete, sender=BankStatement)
def delete_statement_file(sender, instance, **kwargs):
    """Al eliminar una cartola se borra su archivo (organizations/retention.py lo difiere al confirmar)."""
    if getattr(instance, 'defer_file_deletion', False):
        return
    if instance.file:
        instance.file.delete(save=False)
