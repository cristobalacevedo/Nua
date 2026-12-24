from django.utils import timezone
from rest_framework import serializers
from organizations.plans import check_storage_quota
from core.public_ids import public_id
from organizations.scoping import OrganizationScopedSerializer, organization_id_of, scope_queryset
from people.models import PersonType
from reconciliation.codes import payment_code
from .models import Property, PropertyType, Rental, PropertyImage, Payment, Expense
from .refs import person_ref, property_ref
from .late_fees import DAILY, FIXED, MAX_DAILY_PERCENT, MAX_GRACE_DAYS, accrued, settle_late_fee
from .uf_canon import UFUnavailable, last_known_uf, reprice, to_clp

# Todos heredan OrganizationScopedSerializer: `organization` es de solo lectura y los campos FK
# (propiedad, arrendatario, contrato…) solo aceptan registros de la corredora de quien pide.

MAX_CLP = 2_147_483_647  # máximo de un IntegerField

ARCHIVED_MESSAGE = "La propiedad está archivada: desarchívala para {}."


def _check_upload(serializer, upload, replaced_bytes=0):
    """Fotos y boletas cuentan para el almacenamiento del plan (plan, sección 4.6)."""
    request = serializer.context.get('request')
    organization = getattr(getattr(request, 'user', None), 'organization', None)
    if upload and organization is not None:
        check_storage_quota(organization, upload.size, freed_bytes=replaced_bytes)


class PropertyImageSerializer(OrganizationScopedSerializer):
    class Meta:
        model = PropertyImage
        # property se escribe al subir una foto desde la ficha; las fotos vienen anidadas en la propiedad.
        fields = ('id', 'property', 'image', 'is_main', 'file_size', 'created_at')
        read_only_fields = ('file_size',)

    def validate(self, attrs):
        prop = attrs.get('property') or getattr(self.instance, 'property', None)
        if prop is not None and prop.is_archived and 'image' in attrs:
            raise serializers.ValidationError({'property': ARCHIVED_MESSAGE.format('agregarle fotos')})
        _check_upload(self, attrs.get('image'), getattr(self.instance, 'file_size', 0))
        return attrs

class PropertyTypeSerializer(OrganizationScopedSerializer):
    """
    Catálogo de tipos de propiedad: los globales de Nua (`is_global`) y los propios de la corredora.
    `properties_count` dice cuántas propiedades de la corredora lo usan: con alguna, no se puede
    eliminar (PROTECT). El nombre no se repite entre los globales y los propios, sin importar mayúsculas.
    """

    properties_count = serializers.SerializerMethodField()
    is_global = serializers.SerializerMethodField()

    class Meta:
        model = PropertyType
        fields = '__all__'

    def get_properties_count(self, obj) -> int:
        count = getattr(obj, 'properties_count', None)  # anotado en PropertyTypeViewSet
        if count is None:
            count = obj.property_set.filter(organization_id=organization_id_of(self.context.get('request'))).count()
        return count

    def get_is_global(self, obj) -> bool:
        return obj.organization_id is None

    def validate_name(self, value):
        name = value.strip()
        if not name:
            raise serializers.ValidationError("Falta el nombre del tipo.")
        visible = scope_queryset(PropertyType.objects.all(), organization_id_of(self.context.get('request')))
        duplicates = visible.filter(name__iexact=name)
        if self.instance is not None:
            duplicates = duplicates.exclude(pk=self.instance.pk)
        if duplicates.exists():
            raise serializers.ValidationError(f"Ya existe el tipo «{name}».")
        return name

class PropertySerializer(OrganizationScopedSerializer):
    town_name = serializers.CharField(source='town.name', read_only=True)
    property_type_name = serializers.CharField(source='property_type.name', read_only=True)
    landlord_name = serializers.SerializerMethodField()
    current_tenant_name = serializers.SerializerMethodField()
    is_rented = serializers.SerializerMethodField()
    images = PropertyImageSerializer(many=True, read_only=True)

    # Detail fields
    town_detail = serializers.SerializerMethodField()
    # B4: contrato vigente (de los contratos precargados por PropertyViewSet) y cantidad de
    # contratos (anotada), que decide si la propiedad se puede eliminar.
    current_rental = serializers.SerializerMethodField()
    rentals_count = serializers.SerializerMethodField()
    # Corredor a cargo (plan, 4.5): `agent` es el id; aquí, su nombre para la lista y la ficha.
    agent_detail = serializers.SerializerMethodField()

    class Meta:
        model = Property
        fields = '__all__'
        # Se archiva y desarchiva con sus acciones (POST .../archive/ y .../unarchive/), no con PATCH.
        read_only_fields = ('created_at', 'updated_at', 'created_by', 'updated_by', 'available_since',
                            'archived_at', 'archive_reason')

    def get_agent_detail(self, obj):
        agent = obj.agent
        if agent is None:
            return None
        return {'id': public_id(agent), 'full_name': agent.get_full_name() or agent.email, 'role': agent.role}

    def validate_agent(self, agent):
        if agent is not None and (agent.role == 'GUEST' or not agent.is_active):
            raise serializers.ValidationError("Una propiedad queda a cargo de alguien del equipo con cuenta activa, no de un invitado.")
        return agent

    def _assign_agent(self, attrs):
        """
        Al crear, la propiedad queda a cargo de quien la crea, salvo que un titular, administrador o
        supervisor elija a otra persona. Solo ellos la reasignan después.
        """
        from accounts.permissions import can_assign_agents

        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if user is None or not user.is_authenticated:
            return
        can_assign = can_assign_agents(user)
        if self.instance is None:
            chosen = attrs.get('agent')
            if chosen is None:
                attrs['agent'] = user
            elif chosen != user and not can_assign:
                raise serializers.ValidationError({'agent': "No puedes dejar la propiedad a cargo de otra persona."})
        elif 'agent' in attrs and attrs['agent'] != self.instance.agent and not can_assign:
            raise serializers.ValidationError({'agent': "Solo el titular, un administrador o un supervisor reasignan propiedades."})

    def _active_rental(self, obj):
        # Con prefetch se filtra en memoria; sin él (p. ej. al crear) se consulta.
        rentals = obj.rentals.all() if 'rentals' in getattr(obj, '_prefetched_objects_cache', {}) else \
            obj.rentals.filter(active=True).select_related('tenant')
        active = [r for r in rentals if r.active]
        return max(active, key=lambda r: (r.created_at, r.id)) if active else None

    def get_current_rental(self, obj):
        rental = self._active_rental(obj)
        if rental is None:
            return None
        return {
            'id': public_id(rental),
            'tenant': person_ref(rental.tenant),
            'price_clp': rental.price_clp,
            'price_uf': str(rental.price_uf) if rental.is_uf else None,
            'start_date': rental.start_date.isoformat(),
            'end_date': rental.end_date.isoformat() if rental.end_date else None,
            'status': rental.status_on(timezone.localdate()),
        }

    def get_rentals_count(self, obj):
        count = getattr(obj, 'rentals_count', None)
        return count if count is not None else obj.rentals.count()

    def get_town_detail(self, obj):
        if obj.town:
            return {
                'id': obj.town.id,
                'name': obj.town.name,
                'region': obj.town.region.id if obj.town.region else None
            }
        return None

    def get_landlord_name(self, obj):
        if obj.landlord:
            return f"{obj.landlord.name} {obj.landlord.surname}".strip()
        return "N/A"

    def get_is_rented(self, obj):
        return obj.available is False

    def get_current_tenant_name(self, obj):
        rental = self._active_rental(obj) if obj.available is False else None
        return f"{rental.tenant.name} {rental.tenant.surname}".strip() if rental else "N/A"

    # Cantidades que no pueden ser negativas. "floor" queda fuera: un subterráneo es piso -1.
    NON_NEGATIVE_FIELDS = ('price_clp', 'price_uf', 'room_qty', 'bath_qty', 'parking_qty',
                           'storage_qty', 'floor_qty')

    def validate_landlord(self, value):
        if value.type != PersonType.LANDLORD:
            raise serializers.ValidationError("La persona seleccionada no está registrada como propietario.")
        return value

    def validate_rol_sii(self, value):
        # Único dentro de la corredora (constraint unique_property_rol_sii_per_organization).
        value = (value or '').strip() or None
        if value:
            organization_id = getattr(self.instance, 'organization_id', None) or organization_id_of(self.context.get('request'))
            duplicates = Property.objects.filter(organization_id=organization_id, rol_sii=value)
            if self.instance is not None:
                duplicates = duplicates.exclude(pk=self.instance.pk)
            if duplicates.exists():
                raise serializers.ValidationError("Ya hay una propiedad con este rol SII en tu corredora.")
        return value

    def validate(self, attrs):
        creating = self.instance is None
        if not creating and self.instance.is_archived:
            raise serializers.ValidationError({'detail': ARCHIVED_MESSAGE.format('editarla')})
        self._assign_agent(attrs)

        def current(field):
            return attrs[field] if field in attrs else getattr(self.instance, field, None)

        errors = {}
        if creating or 'size' in attrs:
            size = current('size')
            if size is None or size <= 0:
                errors['size'] = 'La superficie debe ser mayor a 0 m².'
        for field in self.NON_NEGATIVE_FIELDS:
            value = attrs.get(field)
            if value is not None and value < 0:
                errors[field] = 'Este valor no puede ser negativo.'

        # El precio "principal" (UF o CLP, según is_uf) es obligatorio y mayor a 0.
        if creating or {'is_uf', 'price_clp', 'price_uf'} & attrs.keys():
            is_uf = bool(current('is_uf'))
            main_field = 'price_uf' if is_uf else 'price_clp'
            main_price = current(main_field)
            if main_field not in errors and (main_price is None or main_price <= 0):
                errors[main_field] = f"El precio en {'UF' if is_uf else 'CLP'} debe ser mayor a 0."

        if errors:
            raise serializers.ValidationError(errors)
        return attrs

class RentalSerializer(OrganizationScopedSerializer):
    tenant_detail = serializers.SerializerMethodField()
    property_detail = serializers.SerializerMethodField()
    # Estado y cuotas (B3), calculados con "hoy" en la zona del usuario y con las cuotas precargadas
    # por RentalViewSet (prefetch ordenado por vencimiento), sin una consulta por contrato.
    status = serializers.SerializerMethodField()
    installments = serializers.SerializerMethodField()
    next_installment = serializers.SerializerMethodField()
    schedule = serializers.SerializerMethodField()
    # Código que el arrendatario escribe en su transferencia (conciliación por cartola, RF07).
    payment_code = serializers.SerializerMethodField()

    class Meta:
        model = Rental
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at', 'created_by', 'updated_by', 'end_date', 'ended_on')
        # Obligatorio solo en los contratos en pesos (validate).
        extra_kwargs = {'price_clp': {'required': False}}

    def _payments(self, obj):
        # Con prefetch vienen en orden; si no (p. ej. al crear), se ordenan aquí.
        return sorted(obj.payments.all(), key=lambda p: (p.due_date, p.id))

    @staticmethod
    def _voided(obj, payment):
        return payment.payment_date is None and obj.ended_on is not None and payment.due_date >= obj.ended_on

    def _accrued_fee(self, obj, payment):
        payment.rental = obj  # ya está a mano: sin otra consulta por cuota
        return accrued(payment, timezone.localdate())

    def get_status(self, obj):
        return obj.status_on(timezone.localdate())

    def get_payment_code(self, obj) -> str:
        return payment_code(obj)

    def get_installments(self, obj):
        """Cuántas cuotas hay pagadas (y cuántas con atraso), atrasadas, por vencer y sin efecto."""
        today = timezone.localdate()
        summary = {'total': 0, 'paid': 0, 'paid_late': 0, 'overdue': 0, 'pending': 0, 'voided': 0}
        for payment in self._payments(obj):
            summary['total'] += 1
            if payment.payment_date:
                summary['paid'] += 1
                summary['paid_late'] += payment.payment_date > payment.due_date
            elif self._voided(obj, payment):
                summary['voided'] += 1
            elif payment.due_date < today:
                summary['overdue'] += 1
            else:
                summary['pending'] += 1
        return summary

    def get_next_installment(self, obj):
        """La primera cuota vigente sin pagar (puede estar atrasada)."""
        for payment in self._payments(obj):
            if payment.payment_date is None and not self._voided(obj, payment):
                return {'id': public_id(payment), 'due_date': payment.due_date.isoformat(),
                        'amount': payment.amount, 'estimated': payment.estimated,
                        'late_fee_due': self._accrued_fee(obj, payment)}
        return None

    def get_schedule(self, obj):
        """Todas las cuotas, para la grilla de la lista y la ficha."""
        return [{
            'id': public_id(payment),
            'due_date': payment.due_date.isoformat(),
            'payment_date': payment.payment_date.isoformat() if payment.payment_date else None,
            'amount': payment.amount,
            'amount_uf': str(payment.amount_uf) if payment.amount_uf is not None else None,
            'estimated': payment.estimated,
            'late_fee': payment.late_fee,
            'late_fee_due': self._accrued_fee(obj, payment),
            'voided': self._voided(obj, payment),
        } for payment in self._payments(obj)]

    def get_tenant_detail(self, obj):
        if obj.tenant:
            return {
                'id': public_id(obj.tenant),
                'full_name': f"{obj.tenant.name} {obj.tenant.surname}".strip(),
                'rut': obj.tenant.rut
            }
        return None

    def get_property_detail(self, obj):
        if obj.property:
            return {
                'id': public_id(obj.property),
                'street_name': obj.property.street_name,
                'num1': obj.property.num1,
                'num2': obj.property.num2 or '',
                'town_name': obj.property.town.name if obj.property.town else "N/A",
                # La ficha del arriendo muestra el propietario sin otra consulta.
                'landlord': {
                    'id': public_id(obj.property.landlord),
                    'full_name': f"{obj.property.landlord.name} {obj.property.landlord.surname}".strip(),
                } if obj.property.landlord_id else None,
            }
        return None

    # Condiciones que definen el calendario de pagos generado al crear el contrato.
    # Cambiarlas después dejaría los pagos desalineados con el contrato.
    IMMUTABLE_TERMS = {
        'property': 'la propiedad',
        'tenant': 'el arrendatario',
        'is_uf': 'la moneda del arriendo',
        'price_clp': 'el valor del arriendo',
        'price_uf': 'el valor del arriendo',
        'duration_months': 'la duración',
        'start_date': 'la fecha de inicio',
        'is_prorated': 'el prorrateo',
        'prorated_amount': 'el monto prorrateado',
        'prorated_uf': 'el monto prorrateado',
        'late_fee_type': 'la multa por atraso',
        'late_fee_value': 'la multa por atraso',
        'late_fee_grace_days': 'los días de gracia',
    }

    def _validate_immutable_terms(self, attrs):
        errors = {
            field: (
                f"No se puede modificar {label} de un contrato existente. "
                "Para cambiar las condiciones, finaliza este contrato y crea uno nuevo."
            )
            for field, label in self.IMMUTABLE_TERMS.items()
            if field in attrs and attrs[field] != getattr(self.instance, field)
        }
        if errors:
            raise serializers.ValidationError(errors)

    def validate(self, attrs):
        if self.instance is not None:
            if self.instance.is_uf:
                attrs.pop('price_clp', None)  # lo calcula uf_canon con la UF del día
            self._validate_immutable_terms(attrs)

        tenant = attrs.get('tenant')
        if self.instance is None and tenant is not None:
            if tenant.type != PersonType.TENANT:
                raise serializers.ValidationError({
                    'tenant': 'La persona seleccionada no está registrada como arrendatario.'
                })
            if not tenant.active:
                raise serializers.ValidationError({'tenant': 'El arrendatario seleccionado está inactivo.'})

        prop = attrs.get('property')
        # If creating a new rental, ensure the property is available and active
        if not self.instance and prop:
            if not prop.available:
                raise serializers.ValidationError({
                    'property': 'Esta propiedad ya se encuentra arrendada y no está disponible.'
                })
            if not prop.active:
                raise serializers.ValidationError({
                    'property': 'Esta propiedad se encuentra inactiva.'
                })
            if prop.is_archived:
                raise serializers.ValidationError({'property': ARCHIVED_MESSAGE.format('arrendarla')})

        # Canon en pesos o en UF: cada moneda usa sus propios campos y los de la otra quedan vacíos.
        is_uf = attrs.get('is_uf', self.instance.is_uf if self.instance else False)
        price_field, prorated_field = ('price_uf', 'prorated_uf') if is_uf else ('price_clp', 'prorated_amount')
        if self.instance is None:
            if attrs.get(price_field) is None:
                raise serializers.ValidationError({price_field: 'Este campo es requerido.'}, code='required')
            for other in ('price_clp', 'prorated_amount') if is_uf else ('price_uf', 'prorated_uf'):
                attrs.pop(other, None)

        price = attrs.get(price_field)
        if price is not None and price <= 0:
            raise serializers.ValidationError({
                price_field: f"El valor del arriendo debe ser mayor a 0 {'UF' if is_uf else 'CLP'}."
            })
        if self.instance is None and is_uf:
            try:
                attrs['price_clp'] = to_clp(price, last_known_uf(timezone.localdate())[0])
            except UFUnavailable as exc:
                raise serializers.ValidationError({'price_uf': exc.message})
            if attrs['price_clp'] > MAX_CLP:
                raise serializers.ValidationError({'price_uf': 'El valor del arriendo es demasiado alto.'})

        duration = attrs.get('duration_months')
        if duration is not None and duration < 1:
            raise serializers.ValidationError({
                'duration_months': 'La duración del contrato debe ser de al menos 1 mes.'
            })

        is_prorated = attrs.get('is_prorated', False)
        prorated_amount = attrs.get(prorated_field)
        if is_prorated and (prorated_amount is None or prorated_amount <= 0):
            raise serializers.ValidationError({
                prorated_field: 'Si el contrato es prorrateado, debe indicar un monto proporcional mayor a 0.'
            })
        if is_prorated and price is not None and prorated_amount > price:
            raise serializers.ValidationError({
                prorated_field: 'El monto prorrateado no puede ser mayor al valor mensual del arriendo.'
            })

        self._validate_late_fee(attrs)
        return attrs

    def _validate_late_fee(self, attrs):
        """La cláusula de multa por atraso (properties/late_fees.py), solo al crear: después es inmutable."""
        if self.instance is not None:
            return
        kind, value = attrs.get('late_fee_type', ''), attrs.get('late_fee_value')
        if not kind:
            attrs.update(late_fee_type='', late_fee_value=None, late_fee_grace_days=0)
            return
        errors = {}
        if value is None or value <= 0:
            errors['late_fee_value'] = 'Indica de cuánto es la multa.'
        elif kind == DAILY and value > MAX_DAILY_PERCENT:
            errors['late_fee_value'] = f'La multa por día no puede pasar de {MAX_DAILY_PERCENT} % del arriendo.'
        elif kind == FIXED and value != value.to_integral_value():
            errors['late_fee_value'] = 'El monto de la multa va en pesos, sin decimales.'
        if attrs.get('late_fee_grace_days', 0) > MAX_GRACE_DAYS:
            errors['late_fee_grace_days'] = f'Los días de gracia no pueden pasar de {MAX_GRACE_DAYS}.'
        if errors:
            raise serializers.ValidationError(errors)

class PaymentSerializer(OrganizationScopedSerializer):
    # Sin pagar y con vencimiento desde la finalización del contrato: no se cobra (B3).
    voided = serializers.BooleanField(read_only=True)
    # Número de la cuota en su contrato; lo anota PaymentViewSet (null al crear una cuota suelta).
    number = serializers.SerializerMethodField()
    # Cuota en UF cuyo monto en pesos se fija al vencer o al pagarla (properties/uf_canon.py).
    estimated = serializers.BooleanField(read_only=True)
    rental_detail = serializers.SerializerMethodField()
    # Multa por atraso (RF08): la que lleva hoy una cuota sin pagar y, al registrar el pago, si se cobra
    # (por defecto) o se condona.
    late_fee_due = serializers.SerializerMethodField()
    charge_late_fee = serializers.BooleanField(write_only=True, required=False)

    class Meta:
        model = Payment
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at', 'amount_uf', 'uf_value', 'uf_date', 'late_fee',
                            'late_fee_waived')

    def get_number(self, obj):
        return getattr(obj, 'installment_number', None)

    def get_late_fee_due(self, obj) -> int:
        return accrued(obj, timezone.localdate())

    def get_rental_detail(self, obj):
        rental = obj.rental
        return {
            'id': public_id(rental),
            'late_fee': {'type': rental.late_fee_type, 'value': str(rental.late_fee_value),
                         'grace_days': rental.late_fee_grace_days} if rental.late_fee_type else None,
            'active': rental.active,
            'ended_on': rental.ended_on.isoformat() if rental.ended_on else None,
            'duration_months': rental.duration_months,
            'payment_method': rental.payment_method,
            'property': property_ref(rental.property),
            'tenant': person_ref(rental.tenant),
        }

    # La cuota la genera el contrato (RentalViewSet.perform_create). Después solo se registra
    # o anula el cobro (payment_date, payment_method); no se mueve a otro contrato ni cambia su monto.
    SCHEDULE_FIELDS = {'rental': 'el contrato', 'due_date': 'la fecha de vencimiento', 'amount': 'el monto'}

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError('El monto del pago debe ser mayor a 0 CLP.')
        return value

    def validate_payment_date(self, value):
        if value is not None and value > timezone.localdate():
            raise serializers.ValidationError('La fecha de pago no puede ser futura.')
        return value

    def validate(self, attrs):
        if self.instance is not None:
            errors = {
                field: f"No se puede modificar {label} de una cuota existente."
                for field, label in self.SCHEDULE_FIELDS.items()
                if field in attrs and attrs[field] != getattr(self.instance, field)
            }
            if errors:
                raise serializers.ValidationError(errors)
        return attrs

    def create(self, validated_data):
        validated_data.pop('charge_late_fee', None)
        return super().create(validated_data)

    def update(self, instance, validated_data):
        charge = validated_data.pop('charge_late_fee', None)
        if 'payment_date' in validated_data:
            # Un contrato en UF: el monto en pesos depende de si se paga antes de vencer.
            instance.payment_date = validated_data['payment_date']
            try:
                reprice(instance, timezone.localdate())
            except UFUnavailable as exc:
                raise serializers.ValidationError({'payment_date': exc.message})
            validated_data.pop('amount', None)  # validate() ya exigió que fuera el de la cuota
        if 'payment_date' in validated_data or charge is not None:
            # Sin indicarlo: se cobra, o sigue como estaba si solo se corrige la fecha.
            settle_late_fee(instance, not instance.late_fee_waived if charge is None else charge)
        return super().update(instance, validated_data)

class ExpenseSerializer(OrganizationScopedSerializer):
    property_name = serializers.CharField(source='property.street_name', read_only=True)
    # Dirección, comuna y propietario de la propiedad, para la lista y la ficha del gasto.
    property_detail = serializers.SerializerMethodField()

    class Meta:
        model = Expense
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at', 'file_size')

    def validate(self, attrs):
        if attrs.get('invoice_image'):
            _check_upload(self, attrs['invoice_image'], getattr(self.instance, 'file_size', 0))
        return attrs

    def get_property_detail(self, obj):
        prop = obj.property
        return {**property_ref(prop), 'landlord': person_ref(prop.landlord) if prop.landlord_id else None}

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError('El monto del gasto debe ser mayor a 0 CLP.')
        return value

    def validate_date(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError('La fecha del gasto no puede ser futura.')
        return value


class HistoryEventSerializer(serializers.Serializer):
    """Un hecho de la historia de un contrato (properties/history.py)."""
    id = serializers.CharField()
    date = serializers.DateTimeField()
    type = serializers.ChoiceField(choices=('created', 'installments', 'ended', 'reactivated', 'updated', 'paid',
                                            'annulled', 'priced', 'notice'))
    title = serializers.CharField()
    detail = serializers.CharField()
    user = serializers.CharField()
