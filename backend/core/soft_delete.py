"""
Eliminación lógica (RF11): lo que se elimina de la cartera queda en la base con `deleted_at` y deja de verse.

- `Modelo.objects` (y las relaciones inversas, `contrato.payments`) entrega solo lo vigente; `all_objects`,
  también lo eliminado.
- `delete()` sigue las mismas reglas que un borrado de Django (on_delete, señales pre_delete y post_delete, así
  un pago cobrado o un propietario con propiedades se siguen protegiendo), pero solo mira y marca lo vigente.
  Lo que cuelga con CASCADE y no es de eliminación lógica (las fotos de una propiedad) se borra de verdad.
- `hard_delete()` borra las filas: solo lo usan la retención (organizations/retention.py) y los datos de los
  e2e. La app no puede: el rol `nua_app` no tiene DELETE en estas tablas (organizations/history_guard.py).

Un join hacia una relación inversa (`Count('rentals')`, `filter(properties__…)`) no pasa por el manager: ahí se
filtra `rentals__deleted_at__isnull=True`.
"""
from collections import Counter
from operator import attrgetter

from django.db import models, transaction
from django.db.models import sql
from django.db.models.deletion import Collector
from django.db.models.signals import post_delete, pre_delete
from django.utils import timezone


class SoftCollector(Collector):
    """El Collector de Django, que respeta on_delete, pero solo ve lo vigente y marca en vez de borrar."""

    def can_fast_delete(self, *args, **kwargs):
        return False  # todo pasa por las señales

    def related_objects(self, related_model, related_fields, objs):
        related = super().related_objects(related_model, related_fields, objs)
        return related.filter(deleted_at__isnull=True) if issubclass(related_model, SoftDeleteModel) else related

    def soft_delete(self):
        self.sort()
        now = timezone.now()
        deleted = Counter()
        with transaction.atomic(using=self.using, savepoint=False):
            for model, instance in self.instances_with_model():
                pre_delete.send(sender=model, instance=instance, using=self.using, origin=self.origin)
            for (field, value), groups in self.field_updates.items():  # SET_NULL
                pks = [obj.pk for group in groups for obj in group]
                field.model._base_manager.using(self.using).filter(pk__in=pks).update(**{field.name: value})
            for model, instances in self.data.items():
                instances = sorted(instances, key=attrgetter('pk'), reverse=True)
                pks = [obj.pk for obj in instances]
                if issubclass(model, SoftDeleteModel):
                    count = model.all_objects.using(self.using).filter(pk__in=pks).update(deleted_at=now)
                    for instance in instances:
                        instance.deleted_at = now
                else:
                    count = sql.DeleteQuery(model).delete_batch(pks, self.using)
                deleted[model._meta.label] += count
                for instance in instances:
                    # simple_history deja aquí la versión "-" del registro.
                    post_delete.send(sender=model, instance=instance, using=self.using, origin=self.origin)
        return sum(deleted.values()), dict(deleted)


class SoftDeleteQuerySet(models.QuerySet):
    def delete(self):
        collector = SoftCollector(using=self.db, origin=self)
        collector.collect(self._chain())
        return collector.soft_delete()

    delete.alters_data = True
    delete.queryset_only = True

    def hard_delete(self):
        return super().delete()

    hard_delete.alters_data = True
    hard_delete.queryset_only = True


class SoftDeleteManager(models.Manager):
    """Solo lo vigente. Con un queryset propio: `SoftDeleteManager.from_queryset(MiQuerySet)()`."""

    def get_queryset(self):
        return super().get_queryset().filter(deleted_at__isnull=True)


class SoftDeleteModel(models.Model):
    deleted_at = models.DateTimeField(null=True, blank=True, editable=False)

    objects = SoftDeleteManager.from_queryset(SoftDeleteQuerySet)()
    all_objects = models.Manager.from_queryset(SoftDeleteQuerySet)()

    class Meta:
        abstract = True

    def delete(self, using=None, keep_parents=False):
        collector = SoftCollector(using=using or self._state.db, origin=self)
        collector.collect([self], keep_parents=keep_parents)
        return collector.soft_delete()

    delete.alters_data = True
