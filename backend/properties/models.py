from datetime import timedelta

from dateutil.relativedelta import relativedelta
from django.db import models
from django.db.models import F, Q
from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.utils import timezone
from core.fields import EncryptedCharField, EncryptedFloatField, EncryptedJSONField, EncryptedTextField
from core.models import Town
from organizations.models import _file_size, inherit_organization
from people.models import Person
from core.models_base import PublicIdModel, TimeStampedModel
from core.soft_delete import SoftDeleteManager, SoftDeleteModel, SoftDeleteQuerySet


def organization_fk(related_name, null=False):
    """FK a la corredora dueña del registro (plan, sección 4.3). Va en cada tabla de la cartera,
    desnormalizada, para que el filtro (y más adelante la RLS) no necesite joins."""
    return models.ForeignKey('organizations.Organization', on_delete=models.PROTECT, related_name=related_name,
                             null=null, blank=null)


class PropertyType(SoftDeleteModel, PublicIdModel, TimeStampedModel):
    # Sin corredora: tipo global de Nua (lo edita el staff). Con corredora: propio de esa corredora.
    organization = organization_fk('property_types', null=True)
    name = models.CharField(max_length=255)

    def __str__(self):
        return self.name

class Property(SoftDeleteModel, PublicIdModel, TimeStampedModel):
    organization = organization_fk('properties')
    # Address Embeddable Equivalent
    street_name = models.CharField(max_length=255)
    num1 = models.CharField(max_length=50)
    num2 = models.CharField(max_length=50, blank=True, null=True)
    town = models.ForeignKey(Town, on_delete=models.PROTECT)

    # Property Fields
    landlord = models.ForeignKey(Person, on_delete=models.PROTECT, related_name='properties')
    property_type = models.ForeignKey(PropertyType, on_delete=models.PROTECT)
    
    size = models.IntegerField()
    # Único dentro de la corredora (constraint en Meta): otra corredora puede administrar la misma propiedad.
    rol_sii = models.CharField(max_length=50, null=True, blank=True)
    price_uf = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    price_clp = models.IntegerField(null=True, blank=True)
    is_uf = models.BooleanField(default=False)
    available = models.BooleanField(default=True)
    # Desde cuándo está disponible (null mientras está arrendada). Lo mantiene RentalViewSet al
    # crear, finalizar, reactivar o borrar contratos; una propiedad nueva parte disponible hoy.
    available_since = models.DateField(null=True, blank=True)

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

    # Comisión de administración sobre el arriendo cobrado, IVA incluido: se descuenta en la liquidación del
    # propietario (RF08, documents/services.py). Nulo o 0: sin comisión.
    management_fee_percent = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True, validators=[
        MinValueValidator(0), MaxValueValidator(100)])

    # Corredor a cargo (plan, sección 4.5): con "solo las propias", el Corredor ve solo las suyas.
    # Nulo en las propiedades anteriores a este campo; PROTECT: antes de eliminar una cuenta se reasigna.
    agent = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='assigned_properties', on_delete=models.PROTECT,
                              null=True, blank=True)

    # Archivada (plan, sección 4.6): sale de las listas, no cuenta para el límite del plan, no admite
    # contratos ni ediciones y conserva su historial. Solo sin contratos activos (POST .../archive/).
    archived_at = models.DateTimeField(null=True, blank=True)
    archive_reason = models.CharField(max_length=255, blank=True)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='properties_created', on_delete=models.SET_NULL, null=True)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='properties_updated', on_delete=models.SET_NULL, null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['organization', 'rol_sii'],
                                    condition=Q(rol_sii__isnull=False) & ~Q(rol_sii='') & Q(deleted_at__isnull=True),
                                    name='unique_property_rol_sii_per_organization'),
        ]
        indexes = [models.Index(fields=['organization', 'available'], name='property_org_available_idx'),
                   models.Index(fields=['organization', 'agent'], name='property_org_agent_idx'),
                   models.Index(fields=['organization', 'archived_at'], name='property_org_archived_idx')]

    def save(self, *args, **kwargs):
        inherit_organization(self, 'landlord')
        if self.agent_id and self.agent.organization_id != self.organization_id:
            raise ValueError("Property.agent pertenece a otra corredora.")
        if self._state.adding and self.available and self.available_since is None:
            self.available_since = timezone.localdate()
        super().save(*args, **kwargs)

    @property
    def is_archived(self):
        return self.archived_at is not None

    def mark_available(self, available, today=None):
        """Cambia la disponibilidad y su fecha (no guarda)."""
        if available and not self.available:
            self.available_since = today or timezone.localdate()
        elif not available:
            self.available_since = None
        self.available = available

    def __str__(self):
        return f"Property at {self.street_name} {self.num1}"



ENDING_WINDOW_DAYS = 30


class RentalStatus(models.TextChoices):
    CURRENT = 'current', 'Vigente'
    ENDING = 'ending', 'Por terminar'
    UPCOMING = 'upcoming', 'Por comenzar'
    ENDED = 'ended', 'Finalizado'


class RentalQuerySet(SoftDeleteQuerySet):
    def with_status(self, status, today):
        """
        Contratos en un estado, con `today` en la zona del usuario. "Por terminar" incluye los
        que ya pasaron su término y siguen activos (falta finalizarlos o renovarlos).
        """
        window_end = today + timedelta(days=ENDING_WINDOW_DAYS)
        if status == RentalStatus.ENDED:
            return self.filter(active=False)
        if status == RentalStatus.UPCOMING:
            return self.filter(active=True, start_date__gt=today)
        if status == RentalStatus.ENDING:
            return self.filter(active=True, start_date__lte=today, end_date__lte=window_end)
        if status == RentalStatus.CURRENT:
            return self.filter(active=True, start_date__lte=today, end_date__gt=window_end)
        return self.none()


class Rental(SoftDeleteModel, PublicIdModel, TimeStampedModel):
    organization = organization_fk('rentals')
    property = models.ForeignKey(Property, on_delete=models.PROTECT, related_name='rentals')
    tenant = models.ForeignKey(Person, on_delete=models.PROTECT, related_name='rentals')
    # Canon mensual en pesos. En un contrato en UF (is_uf) se pacta price_uf y price_clp es su valor a la
    # última UF conocida, que uf_canon.refresh_uf_amounts actualiza cada día.
    price_clp = models.IntegerField()
    is_uf = models.BooleanField(default=False)
    price_uf = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    duration_months = models.IntegerField()
    start_date = models.DateField()
    is_prorated = models.BooleanField(default=False)
    # Primera cuota prorrateada: en pesos o, en un contrato en UF, en UF.
    prorated_amount = models.IntegerField(null=True, blank=True)
    prorated_uf = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    
    # Cláusula de multa por atraso (RF08, properties/late_fees.py): sin tipo, el contrato no la tiene. El valor es
    # el porcentaje del canon por día de atraso o los pesos por cuota.
    late_fee_type = models.CharField(max_length=10, blank=True, default='', choices=[
        ('daily', 'Porcentaje por día de atraso'),
        ('fixed', 'Monto fijo por cuota atrasada'),
    ])
    late_fee_value = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    late_fee_grace_days = models.PositiveSmallIntegerField(default=0)

    payment_method = models.CharField(max_length=50, choices=[
        ('Transferencia', 'Transferencia Bancaria'),
        ('Efectivo', 'Efectivo'),
        ('Cheque', 'Cheque'),
        ('Otro', 'Otro')
    ], default='Transferencia')

    active = models.BooleanField(default=True, db_index=True)
    expiration_notified = models.BooleanField(default=False, db_index=True)
    # Término del plazo: inicio + duración en meses (relativedelta, igual que el calendario de
    # cuotas). Se calcula al guardar; las condiciones del contrato no cambian después de crearlo.
    end_date = models.DateField(null=True, blank=True, editable=False, db_index=True)
    # Día en que se finalizó el contrato (null mientras está activo). Las cuotas sin pagar que
    # vencen desde ese día quedan sin efecto (ver PaymentQuerySet.in_force), pero no se borran.
    ended_on = models.DateField(null=True, blank=True)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='rentals_created', on_delete=models.SET_NULL, null=True)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='rentals_updated', on_delete=models.SET_NULL, null=True)

    objects = SoftDeleteManager.from_queryset(RentalQuerySet)()

    class Meta:
        indexes = [models.Index(fields=['organization', 'active'], name='rental_org_active_idx')]
        constraints = [models.CheckConstraint(
            name='rental_canon_uf',
            condition=(Q(is_uf=True, price_uf__isnull=False, price_uf__gt=0, prorated_amount__isnull=True)
                       | Q(is_uf=False, price_uf__isnull=True, prorated_uf__isnull=True)),
        ), models.CheckConstraint(
            name='rental_multa_completa',
            condition=(Q(late_fee_type='', late_fee_value__isnull=True, late_fee_grace_days=0)
                       | Q(late_fee_type__in=('daily', 'fixed'), late_fee_value__isnull=False, late_fee_value__gt=0)),
        )]

    def save(self, *args, **kwargs):
        inherit_organization(self, 'property', 'tenant')
        if self.start_date and self.duration_months:
            self.end_date = self.start_date + relativedelta(months=self.duration_months)
        super().save(*args, **kwargs)

    def status_on(self, today):
        """Estado del contrato con `today` en la zona del usuario (misma regla que RentalQuerySet.with_status)."""
        if not self.active:
            return RentalStatus.ENDED
        if self.start_date > today:
            return RentalStatus.UPCOMING
        if self.end_date <= today + timedelta(days=ENDING_WINDOW_DAYS):
            return RentalStatus.ENDING
        return RentalStatus.CURRENT

    def __str__(self):
        return f"Rental of {self.property} by {self.tenant}"


class PaymentQuerySet(SoftDeleteQuerySet):
    def in_force(self):
        """
        Cuotas que siguen vigentes: excluye las que no se pagaron y vencen desde el día en que se
        finalizó su contrato. Las pagadas y las vencidas antes de la finalización se mantienen.
        """
        return self.exclude(voided_q())


def voided_q(prefix=''):
    """Condición de cuota sin efecto; `prefix` sirve para filtrar desde otra relación (p. ej. 'payments__')."""
    return (Q(**{f'{prefix}payment_date__isnull': True})
            & Q(**{f'{prefix}rental__ended_on__isnull': False})
            & Q(**{f'{prefix}due_date__gte': F(f'{prefix}rental__ended_on')}))

class Payment(SoftDeleteModel, PublicIdModel, TimeStampedModel):
    PAYMENT_METHODS = [
        ('Transferencia', 'Transferencia Bancaria'),
        ('Efectivo', 'Efectivo'),
        ('Cheque', 'Cheque'),
        ('Otro', 'Otro')
    ]
    organization = organization_fk('payments')
    rental = models.ForeignKey(Rental, on_delete=models.CASCADE, related_name='payments')
    due_date = models.DateField(db_index=True)
    payment_date = models.DateField(null=True, blank=True, db_index=True)
    # Siempre en pesos. En un contrato en UF es amount_uf por uf_value, la UF del día uf_date
    # (properties/uf_canon.py tiene la regla); en uno en pesos, los tres campos van en null.
    amount = models.IntegerField()
    amount_uf = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    uf_value = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    uf_date = models.DateField(null=True, blank=True)
    payment_method = models.CharField(max_length=50, choices=PAYMENT_METHODS, null=True, blank=True)
    # Multa por atraso (properties/late_fees.py), en pesos y aparte del canon: la cobrada con el pago y la que el
    # corredor decidió no cobrar. Las dos quedan en 0 mientras no se registra el pago.
    late_fee = models.PositiveIntegerField(default=0)
    late_fee_waived = models.PositiveIntegerField(default=0)

    objects = SoftDeleteManager.from_queryset(PaymentQuerySet)()

    class Meta:
        indexes = [models.Index(fields=['organization', 'due_date'], name='payment_org_due_idx')]
        constraints = [models.CheckConstraint(
            name='payment_uf_completa',
            condition=(Q(amount_uf__isnull=True, uf_value__isnull=True, uf_date__isnull=True)
                       | Q(amount_uf__isnull=False, amount_uf__gt=0, uf_value__isnull=False, uf_value__gt=0,
                           uf_date__isnull=False)),
        )]

    def save(self, *args, **kwargs):
        # bulk_create no pasa por aquí: quien lo use debe fijar la corredora (RentalViewSet lo hace).
        inherit_organization(self, 'rental')
        super().save(*args, **kwargs)

    @property
    def voided(self):
        """Sin pagar y con vencimiento desde la finalización del contrato."""
        ended_on = self.rental.ended_on
        return self.payment_date is None and ended_on is not None and self.due_date >= ended_on

    @property
    def estimated(self):
        """En UF, sin pagar y sin la UF de su vencimiento: el monto en pesos todavía puede cambiar."""
        return self.amount_uf is not None and self.payment_date is None and self.uf_date != self.due_date

    def __str__(self):
        return f"Payment for {self.rental} - Due: {self.due_date}"

class Expense(SoftDeleteModel, PublicIdModel, TimeStampedModel):
    organization = organization_fk('expenses')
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
    # Tamaño de la boleta en bytes: cuenta para el límite de almacenamiento del plan.
    file_size = models.PositiveBigIntegerField(default=0, editable=False)

    def save(self, *args, **kwargs):
        inherit_organization(self, 'property')
        self.file_size = _file_size(self.invoice_image)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.category}: {self.description} (${self.amount})"

class PropertyImage(PublicIdModel, TimeStampedModel):
    organization = organization_fk('property_images')
    property = models.ForeignKey(Property, on_delete=models.CASCADE, related_name='images')
    image = models.ImageField(upload_to='properties/')
    is_main = models.BooleanField(default=False)
    # Tamaño de la foto en bytes: cuenta para el límite de almacenamiento del plan.
    file_size = models.PositiveBigIntegerField(default=0, editable=False)

    def save(self, *args, **kwargs):
        inherit_organization(self, 'property')
        self.file_size = _file_size(self.image)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Image for {self.property}"


class RiskAssessment(PublicIdModel, TimeStampedModel):
    """
    Evaluación de riesgo de morosidad guardada (B7): las entradas que se usaron, el resultado del
    modelo y su versión, para que quede la trazabilidad de qué se sabía al firmar. Se crea desde la
    página Riesgo (con el arrendatario y, opcional, su contrato) y, al crear un contrato, la última
    evaluación sin contrato de ese arrendatario se le asocia.
    """
    organization = organization_fk('risk_assessments')
    person = models.ForeignKey(Person, on_delete=models.SET_NULL, null=True, blank=True, related_name='risk_assessments')
    rental = models.ForeignKey(Rental, on_delete=models.SET_NULL, null=True, blank=True, related_name='risk_assessments')
    # Antecedentes crediticios (ingresos, morosidad previa) y lo que se concluyó de ellos: cifrados en reposo
    # (RNF01, core/fields.py). La base no los puede filtrar ni ordenar.
    inputs = EncryptedJSONField()
    score = EncryptedFloatField()
    probability = EncryptedFloatField()
    level = EncryptedCharField(max_length=10)
    rent_to_income = EncryptedFloatField()
    factors = EncryptedJSONField(default=list)
    recommendation = EncryptedTextField()
    model_version = models.CharField(max_length=100)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='risk_assessments_created',
                                   on_delete=models.SET_NULL, null=True, blank=True)

    class Meta:
        ordering = ('-created_at', '-id')

    def save(self, *args, **kwargs):
        # Sin arrendatario ni contrato (un postulante), la corredora la fija la vista.
        inherit_organization(self, 'rental', 'person')
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Riesgo {self.level} ({self.score:.0f}) de {self.person or 'postulante'}"
