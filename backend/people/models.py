from django.db import models
from django.conf import settings
from core.models import Bank, BankAccountType
from core.validators import rut_validator
from core.models_base import TimeStampedModel

class Person(TimeStampedModel):
    rut = models.CharField(max_length=20, validators=[rut_validator])
    name = models.CharField(max_length=255)
    surname = models.CharField(max_length=255)
    email = models.EmailField()
    phone = models.CharField(max_length=50)
    type = models.CharField(max_length=50) # "tenant" - "landlord" - "broker" - "doorman" - "admin"

    bank = models.ForeignKey(Bank, on_delete=models.PROTECT)
    bank_account_type = models.ForeignKey(BankAccountType, on_delete=models.PROTECT)
    account_num = models.CharField(max_length=100)

    active = models.BooleanField(default=True)
    has_rentals = models.BooleanField(default=False)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='people_created', on_delete=models.SET_NULL, null=True)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='people_updated', on_delete=models.SET_NULL, null=True)

    def __str__(self):
        return f"{self.name} {self.surname}"

