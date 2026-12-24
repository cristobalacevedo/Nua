from django.db import models
from django.conf import settings
from .models_base import PublicIdModel, TimeStampedModel

class Country(TimeStampedModel):
    name = models.CharField(max_length=255)

    def __str__(self):
        return self.name

class Region(TimeStampedModel):
    name = models.CharField(max_length=255)
    # PROTECT: borrar un país no debe arrastrar en cascada sus regiones y comunas.
    country = models.ForeignKey(Country, on_delete=models.PROTECT, related_name="regions", null=True, blank=True)

    def __str__(self):
        return self.name

class Town(TimeStampedModel):
    name = models.CharField(max_length=255)
    # PROTECT: borrar una región no debe arrastrar en cascada sus comunas.
    region = models.ForeignKey(Region, on_delete=models.PROTECT, related_name="towns", null=True, blank=True)

    def __str__(self):
        return self.name

class Bank(TimeStampedModel):
    name = models.CharField(max_length=255)

    def __str__(self):
        return self.name

class BankAccountType(TimeStampedModel):
    name = models.CharField(max_length=255)

    def __str__(self):
        return self.name

class Notification(PublicIdModel, TimeStampedModel):
    TYPES = [
        ('payment_due', 'Próximo Vencimiento de Pago'),
        ('payment_overdue', 'Cuota atrasada'),
        ('rental_expiring', 'Arriendo por Vencer'),
        ('system', 'Sistema'),
    ]
    
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='notifications')
    title = models.CharField(max_length=255)
    message = models.TextField()
    type = models.CharField(max_length=50, choices=TYPES)
    is_read = models.BooleanField(default=False)
    link = models.CharField(max_length=255, null=True, blank=True)
    
    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.title} - {self.user.email}"


class UFValue(TimeStampedModel):
    """
    Valor diario de la UF (RF06). Se guarda la primera vez que se obtiene en el día: después de un
    reinicio no se vuelve a consultar la fuente externa, y si ninguna fuente responde se usa el último
    valor guardado (RNF06). Es global, no pertenece a una corredora. Lo maneja `core/uf_utils.py`.
    """
    date = models.DateField(unique=True)
    value = models.DecimalField(max_digits=10, decimal_places=2)

    class Meta:
        ordering = ['-date']
        verbose_name = 'valor de la UF'
        verbose_name_plural = 'valores de la UF'

    def __str__(self):
        return f"UF {self.date.isoformat()}: {self.value}"
