from django.db import models
from django.conf import settings
from core.models import Bank, BankAccountType
from core.utils import format_rut
from core.validators import rut_validator
from core.models_base import PublicIdModel, TimeStampedModel


class PersonType(models.TextChoices):
    LANDLORD = 'landlord', 'Propietario'
    TENANT = 'tenant', 'Arrendatario'
    # Los corredores de la corredora son usuarios (accounts.User); este es el corredor de otra
    # corredora que trae al arrendatario en un canje o comisión compartida.
    BROKER = 'broker', 'Corredor externo'
    DOORMAN = 'doorman', 'Conserje'
    ADMIN = 'admin', 'Administrador'


class Person(PublicIdModel, TimeStampedModel):
    # Corredora dueña del registro: la misma persona puede ser cliente de dos corredoras, con
    # un registro en cada una que la otra no ve.
    organization = models.ForeignKey('organizations.Organization', on_delete=models.PROTECT,
                                     related_name='persons')
    rut = models.CharField(max_length=20, validators=[rut_validator])
    name = models.CharField(max_length=255)
    surname = models.CharField(max_length=255)
    email = models.EmailField()
    phone = models.CharField(max_length=50)
    type = models.CharField(max_length=50, choices=PersonType.choices)

    bank = models.ForeignKey(Bank, on_delete=models.PROTECT)
    bank_account_type = models.ForeignKey(BankAccountType, on_delete=models.PROTECT)
    account_num = models.CharField(max_length=100)

    active = models.BooleanField(default=True)
    has_rentals = models.BooleanField(default=False)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='people_created', on_delete=models.SET_NULL, null=True)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='people_updated', on_delete=models.SET_NULL, null=True)

    class Meta:
        constraints = [
            # En una corredora, una persona puede ser propietario y arrendatario a la vez, pero no dos
            # veces del mismo tipo. Otra corredora puede tener a la misma persona sin saberlo.
            models.UniqueConstraint(fields=['organization', 'rut', 'type'], name='unique_person_rut_type_per_organization'),
        ]

    def save(self, *args, **kwargs):
        # Formato canónico para que "11111111-1" y "11.111.111-1" sean el mismo RUT.
        self.rut = format_rut(self.rut)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.name} {self.surname}"
