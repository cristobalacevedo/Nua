from django.db import models
from django.conf import settings
from core.models import Town
from people.models import Person
from core.models_base import TimeStampedModel

class PropertyType(TimeStampedModel):
    name = models.CharField(max_length=255)

    def __str__(self):
        return self.name

class Property(TimeStampedModel):
    # Address Embeddable Equivalent
    street_name = models.CharField(max_length=255)
    num1 = models.CharField(max_length=50)
    num2 = models.CharField(max_length=50, blank=True, null=True)
    town = models.ForeignKey(Town, on_delete=models.PROTECT)

    # Property Fields
    landlord = models.ForeignKey(Person, on_delete=models.PROTECT, related_name='properties')
    property_type = models.ForeignKey(PropertyType, on_delete=models.PROTECT)
    
    size = models.IntegerField()
    rol_sii = models.CharField(max_length=50, unique=True, null=True, blank=True)
    price_uf = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    price_clp = models.IntegerField(null=True, blank=True)
    is_uf = models.BooleanField(default=False)
    available = models.BooleanField(default=True)

    room_qty = models.IntegerField(null=True, blank=True)
    bath_qty = models.IntegerField(null=True, blank=True)
    floor = models.IntegerField(null=True, blank=True)
    parking_qty = models.IntegerField(null=True, blank=True)
    storage_qty = models.IntegerField(null=True, blank=True)
    floor_qty = models.IntegerField(null=True, blank=True)

    has_balcony = models.BooleanField(default=False)
    in_condo = models.BooleanField(default=False)
    condo_id = models.IntegerField(null=True, blank=True)

    building_has_lift = models.BooleanField(default=False)
    building_has_pool = models.BooleanField(default=False)
    building_has_gym = models.BooleanField(default=False)
    building_has_laundry = models.BooleanField(default=False)
    building_has_bbq = models.BooleanField(default=False)

    has_parking = models.BooleanField(default=False)
    has_garden = models.BooleanField(default=False)
    has_patio = models.BooleanField(default=False)
    has_pool = models.BooleanField(default=False)
    has_storage = models.BooleanField(default=False)
    has_bbq = models.BooleanField(default=False)
    has_terrace = models.BooleanField(default=False)
    has_laundry = models.BooleanField(default=False)

    active = models.BooleanField(default=True)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='properties_created', on_delete=models.SET_NULL, null=True)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='properties_updated', on_delete=models.SET_NULL, null=True)

    def __str__(self):
        return f"Property at {self.street_name} {self.num1}"



class Rental(TimeStampedModel):
    property = models.ForeignKey(Property, on_delete=models.PROTECT, related_name='rentals')
    tenant = models.ForeignKey(Person, on_delete=models.PROTECT, related_name='rentals')
    price_clp = models.IntegerField()
    duration_months = models.IntegerField()
    start_date = models.DateField()
    is_prorated = models.BooleanField(default=False)
    prorated_amount = models.IntegerField(null=True, blank=True)
    
    payment_method = models.CharField(max_length=50, choices=[
        ('Transferencia', 'Transferencia Bancaria'),
        ('Efectivo', 'Efectivo'),
        ('Cheque', 'Cheque'),
        ('Otro', 'Otro')
    ], default='Transferencia')

    active = models.BooleanField(default=True, db_index=True)
    expiration_notified = models.BooleanField(default=False, db_index=True)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='rentals_created', on_delete=models.SET_NULL, null=True)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='rentals_updated', on_delete=models.SET_NULL, null=True)

    def __str__(self):
        return f"Rental of {self.property} by {self.tenant}"

class Payment(TimeStampedModel):
    PAYMENT_METHODS = [
        ('Transferencia', 'Transferencia Bancaria'),
        ('Efectivo', 'Efectivo'),
        ('Cheque', 'Cheque'),
        ('Otro', 'Otro')
    ]
    rental = models.ForeignKey(Rental, on_delete=models.CASCADE, related_name='payments')
    due_date = models.DateField(db_index=True)
    payment_date = models.DateField(null=True, blank=True, db_index=True)
    amount = models.IntegerField()
    payment_method = models.CharField(max_length=50, choices=PAYMENT_METHODS, null=True, blank=True)
    receipt_pdf = models.FileField(upload_to='receipts/', null=True, blank=True)

    def __str__(self):
        return f"Payment for {self.rental} - Due: {self.due_date}"

class Expense(TimeStampedModel):
    property = models.ForeignKey(Property, on_delete=models.CASCADE, related_name='expenses')
    description = models.CharField(max_length=255)
    category = models.CharField(max_length=100, choices=[
        ('Mantenimiento', 'Mantenimiento'),
        ('Reparación', 'Reparación'),
        ('Impuestos', 'Contribuciones/Impuestos'),
        ('Seguros', 'Seguros'),
        ('Otros', 'Otros')
    ])
    amount = models.IntegerField()
    date = models.DateField(db_index=True)
    invoice_image = models.ImageField(upload_to='expenses/', null=True, blank=True)

    def __str__(self):
        return f"{self.category}: {self.description} (${self.amount})"

class PropertyImage(TimeStampedModel):
    property = models.ForeignKey(Property, on_delete=models.CASCADE, related_name='images')
    image = models.ImageField(upload_to='properties/')
    is_main = models.BooleanField(default=False)

    def __str__(self):
        return f"Image for {self.property}"
