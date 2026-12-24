from django.db.models import Prefetch, Sum
from rest_framework import serializers
from core.public_ids import public_id
from core.utils import format_rut
from organizations.scoping import OrganizationScopedSerializer, organization_id_of, scope_for_user
from properties.refs import property_ref
from .models import Person, PersonType

TYPE_LABELS = {PersonType.LANDLORD: "propietario", PersonType.TENANT: "arrendatario"}


class PersonSerializer(OrganizationScopedSerializer):
    full_name = serializers.SerializerMethodField()
    bank_name = serializers.CharField(source='bank.name', read_only=True)
    bank_account_type_display = serializers.CharField(source='bank_account_type.name', read_only=True)
    bank_id = serializers.IntegerField(source='bank.id', read_only=True)
    account_type_id = serializers.IntegerField(source='bank_account_type.id', read_only=True)
    next_payment_date = serializers.SerializerMethodField()
    # Opcional en la entrada: en /api/landlords/ y /api/tenants/ lo fija el endpoint.
    type = serializers.ChoiceField(choices=PersonType.choices, required=False)

    class Meta:
        model = Person
        exclude = ('email_index',)  # interno: con qué se busca el correo cifrado
        read_only_fields = ('created_at', 'updated_at', 'created_by', 'updated_by')
        # La unicidad (rut, tipo) se valida en validate() con un mensaje en español;
        # la restricción unique_person_rut_per_type de la BD queda como respaldo.
        validators = []

    def get_full_name(self, obj):
        return f"{obj.name} {obj.surname}"

    # B5: resumen según el tipo. Propietario: cuántas propiedades tiene, cuántas están arrendadas y
    # la suma mensual de sus arriendos vigentes. Arrendatario: su contrato vigente (propiedad, monto
    # y próxima cuota) y cuántos contratos tiene en total. Los viewsets anotan y precargan estos
    # datos (people/views.py); sin ellos, se consultan aquí.
    summary = serializers.SerializerMethodField()

    @staticmethod
    def _active_rental(obj):
        rentals = getattr(obj, 'active_rentals', None)
        if rentals is None:
            from properties.models import Payment, Rental
            rentals = list(Rental.objects.filter(tenant=obj, active=True).select_related('property__town')
                           .prefetch_related(Prefetch('payments', queryset=Payment.objects.order_by('due_date', 'id'))))
        return max(rentals, key=lambda r: (r.created_at, r.id)) if rentals else None

    @staticmethod
    def _next_installment(rental):
        """Primera cuota vigente sin pagar del contrato (las cuotas vienen ordenadas por vencimiento)."""
        for payment in rental.payments.all():
            voided = rental.ended_on is not None and payment.due_date >= rental.ended_on
            if payment.payment_date is None and not voided:
                return payment
        return None

    def get_next_payment_date(self, obj):
        if obj.type != PersonType.TENANT:
            return None
        rental = self._active_rental(obj)
        payment = self._next_installment(rental) if rental else None
        return payment.due_date.isoformat() if payment else None

    def get_summary(self, obj):
        if obj.type == PersonType.LANDLORD:
            props = getattr(obj, 'properties_total', None)
            if props is None:
                from properties.models import Rental
                return {
                    'properties': obj.properties.count(),
                    'rented': obj.properties.filter(available=False).count(),
                    'monthly_rent': Rental.objects.filter(property__landlord=obj, active=True)
                    .aggregate(total=Sum('price_clp', default=0))['total'],
                }
            return {'properties': props, 'rented': obj.properties_rented, 'monthly_rent': obj.monthly_rent}
        if obj.type == PersonType.TENANT:
            rental = self._active_rental(obj)
            count = getattr(obj, 'rentals_total', None)
            active = None
            if rental:
                payment = self._next_installment(rental)
                active = {
                    'id': public_id(rental),
                    'property': property_ref(rental.property),
                    'price_clp': rental.price_clp,
                    'price_uf': str(rental.price_uf) if rental.is_uf else None,
                    'start_date': rental.start_date.isoformat(),
                    'end_date': rental.end_date.isoformat() if rental.end_date else None,
                    'next_installment': {
                        'id': public_id(payment),
                        'due_date': payment.due_date.isoformat(),
                        'amount': payment.amount,
                    } if payment else None,
                }
            return {'active_rental': active, 'rentals': count if count is not None else obj.rentals.count()}
        return None

    def validate_rut(self, value):
        # El validador del modelo ya comprobó el dígito verificador; aquí se lleva al
        # formato canónico para que la búsqueda de duplicados no dependa de cómo se escribió.
        return format_rut(value)

    def validate(self, attrs):
        endpoint_type = self.context.get('person_type')
        if endpoint_type:
            requested = attrs.get('type')
            if requested and requested != endpoint_type:
                label = TYPE_LABELS.get(endpoint_type, endpoint_type)
                raise serializers.ValidationError({
                    'type': f"Este endpoint solo registra personas de tipo {label}."
                })
            attrs['type'] = endpoint_type

        person_type = attrs.get('type') or getattr(self.instance, 'type', None)
        if not person_type:
            raise serializers.ValidationError({'type': "Debes indicar el tipo de persona."})

        rut = attrs.get('rut') or getattr(self.instance, 'rut', None)
        if rut:
            # Solo dentro de la corredora: otra corredora puede tener a la misma persona y no se revela.
            organization_id = getattr(self.instance, 'organization_id', None) or organization_id_of(self.context.get('request'))
            query = Person.objects.filter(organization_id=organization_id, rut=rut, type=person_type)
            if self.instance is not None:
                query = query.exclude(pk=self.instance.pk)
            if query.exists():
                # Con "solo las propias", el RUT puede ser de un cliente de otro corredor de la corredora:
                # dentro de la corredora se puede decir que existe, no de quién es (plan, 4.5).
                user = getattr(self.context.get('request'), 'user', None)
                if not scope_for_user(query, user).exists():
                    raise serializers.ValidationError({"rut": "Este RUT ya está registrado en la corredora. "
                                                              "Pide a un administrador que te lo asigne."})
                type_label = TYPE_LABELS.get(person_type, "persona")
                raise serializers.ValidationError({"rut": f"Ya existe un {type_label} registrado con este RUT."})
        return attrs
