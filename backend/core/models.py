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
