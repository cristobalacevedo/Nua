"""
Serializers de la API de la consola (plan, sección 4.11). La consola no lee la cartera de ninguna
corredora: el uso sale de OrganizationUsage y el equipo, de las cuentas (campos mínimos).
"""
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import serializers

from accounts.models import PlatformRole, RoleChoices
from core.models import Town
from core.utils import format_rut
from core.validators import rut_validator
from organizations.models import Organization, OrganizationKind, Plan, SubscriptionStatus
from organizations.subscriptions import DEFAULT_TRIAL_DAYS, effective_status
from .models import AuditEntry, StaffMFA

User = get_user_model()


def masked_rut(rut):
    """RUT de una persona natural para el rol Lectura (Ley 21.719): '13.•••.•••-9'."""
    head, _, dv = (rut or '').partition('-')
    parts = head.split('.')
    return f"{parts[0]}.•••.•••-{dv}" if len(parts) == 3 else '•••'


def _viewer(context):
    request = context.get('request')
    return getattr(getattr(request, 'user', None), 'platform_role', None) == PlatformRole.VIEWER


def rut_for(organization, context):
    if organization.is_natural and _viewer(context):
        return masked_rut(organization.rut)
    return organization.rut


def plan_ref(plan):
    return {'id': plan.id, 'code': plan.code, 'name': plan.name, 'price_uf': str(plan.price_uf),
            'includes_risk': plan.includes_risk} if plan else None


def usage_ref(organization):
    # La consola lee el uso calculado (OrganizationUsage), nunca las tablas de la cartera.
    try:
        usage = organization.usage
    except Organization.usage.RelatedObjectDoesNotExist:
        return None
    return {
        'active_properties': usage.active_properties, 'archived_properties': usage.archived_properties,
        'current_rentals': usage.current_rentals, 'users': usage.users, 'active_users_30d': usage.active_users_30d,
        'storage_bytes': usage.storage_bytes, 'last_activity': usage.last_activity, 'computed_at': usage.computed_at,
    }


def subscription_ref(organization, full=False):
    subscription = organization.subscription_or_none
    if subscription is None:
        return None
    data = {
        'status': subscription.status,
        'effective_status': effective_status(organization, timezone.localdate()),
        'plan': plan_ref(subscription.plan),
        'trial_ends_at': subscription.trial_ends_at,
        'next_billing_date': subscription.next_billing_date,
    }
    if full:
        data.update(status_changed_at=subscription.status_changed_at, suspended_at=subscription.suspended_at,
                    cancelled_at=subscription.cancelled_at, status_reason=subscription.status_reason)
    return data


def limits_ref(organization):
    plan = organization.plan
    return {
        'properties': organization.property_limit, 'users': organization.user_limit,
        'storage_mb': organization.storage_limit_mb,
        # Ajustes de Nua por sobre el plan (nulo: lo que diga el plan).
        'adjusted': {'max_properties': organization.max_properties, 'max_users': organization.max_users,
                     'max_storage_mb': organization.max_storage_mb},
        'plan': {'max_properties': plan.max_properties, 'max_users': plan.max_users,
                 'max_storage_mb': plan.max_storage_mb} if plan else None,
    }


class OrganizationListSerializer(serializers.ModelSerializer):
    rut = serializers.SerializerMethodField()
    legal_display = serializers.CharField(read_only=True)
    subscription = serializers.SerializerMethodField()
    usage = serializers.SerializerMethodField()
    limits = serializers.SerializerMethodField()

    class Meta:
        model = Organization
        fields = ('id', 'kind', 'rut', 'display_name', 'legal_display', 'subscription', 'usage', 'limits', 'created_at')

    def get_rut(self, obj):
        return rut_for(obj, self.context)

    def get_subscription(self, obj):
        return subscription_ref(obj)

    def get_usage(self, obj):
        return usage_ref(obj)

    def get_limits(self, obj):
        return limits_ref(obj)


class OrganizationDetailSerializer(OrganizationListSerializer):
    town_detail = serializers.SerializerMethodField()
    legal_representative_rut = serializers.SerializerMethodField()
    titular = serializers.SerializerMethodField()

    class Meta:
        model = Organization
        fields = ('id', 'kind', 'rut', 'display_name', 'legal_display', 'first_names', 'last_names', 'legal_name',
                  'business_activity', 'legal_representative_name', 'legal_representative_rut', 'street',
                  'street_number', 'unit', 'town', 'town_detail', 'phone', 'email', 'billing_email', 'timezone',
                  'property_access', 'subscription', 'limits', 'usage', 'titular', 'purged_at', 'created_at')

    def get_subscription(self, obj):
        return subscription_ref(obj, full=True)

    def get_town_detail(self, obj):
        region = obj.town.region
        return {'id': obj.town_id, 'name': obj.town.name, 'region': region.name if region else None}

    def get_legal_representative_rut(self, obj):
        return obj.legal_representative_rut

    def get_titular(self, obj):
        titular = obj.users.filter(role=RoleChoices.MASTER).first()
        if titular is None:
            return None
        return {'id': titular.id, 'full_name': titular.get_full_name(), 'email': titular.email,
                'last_login': titular.last_login, 'activated': titular.has_usable_password()}


# ── Alta y edición ──

ORGANIZATION_FIELDS = ('rut', 'display_name', 'first_names', 'last_names', 'legal_name', 'business_activity',
                       'legal_representative_name', 'legal_representative_rut', 'street', 'street_number', 'unit',
                       'town', 'phone', 'email', 'billing_email')


def validate_organization_fields(kind, values, instance=None):
    """Mismas reglas que la CheckConstraint por tipo, con mensajes para cada campo."""
    errors = {}
    required = {'street': "Falta la calle.", 'street_number': "Falta el número.", 'town': "Elige la comuna."}
    if kind == OrganizationKind.NATURAL:
        required.update(first_names="Faltan los nombres.", last_names="Faltan los apellidos.")
    else:
        required.update(legal_name="Falta la razón social.", business_activity="Falta el giro.",
                        legal_representative_name="Falta el representante legal.",
                        legal_representative_rut="Falta el RUT del representante.")
    for field, message in required.items():
        value = values.get(field, getattr(instance, field, None) if instance else None)
        if not (value.strip() if isinstance(value, str) else value):
            errors[field] = message
    rut = values.get('rut')
    if rut:
        duplicates = Organization.objects.filter(rut=format_rut(rut))
        if instance is not None:
            duplicates = duplicates.exclude(pk=instance.pk)
        if duplicates.exists():
            errors['rut'] = "Ya hay una corredora con ese RUT."
    if errors:
        raise serializers.ValidationError(errors)


class TitularSerializer(serializers.Serializer):
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    email = serializers.EmailField()
    rut = serializers.CharField(required=False, allow_blank=True, validators=[rut_validator])

    def validate_email(self, value):
        email = value.strip()
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError("Ese correo ya está en uso en Nua: el titular necesita otro.")
        return email


class OrganizationCreateSerializer(serializers.Serializer):
    """Alta atómica (plan, 3.1): corredora, suscripción y titular, con su enlace de activación."""

    kind = serializers.ChoiceField(choices=OrganizationKind.choices)
    rut = serializers.CharField(validators=[rut_validator])
    display_name = serializers.CharField(max_length=255, required=False, allow_blank=True)
    first_names = serializers.CharField(max_length=255, required=False, allow_blank=True)
    last_names = serializers.CharField(max_length=255, required=False, allow_blank=True)
    legal_name = serializers.CharField(max_length=255, required=False, allow_blank=True)
    business_activity = serializers.CharField(max_length=255, required=False, allow_blank=True)
    legal_representative_name = serializers.CharField(max_length=255, required=False, allow_blank=True)
    legal_representative_rut = serializers.CharField(required=False, allow_blank=True, validators=[rut_validator])
    street = serializers.CharField(max_length=255)
    street_number = serializers.CharField(max_length=50)
    unit = serializers.CharField(max_length=50, required=False, allow_blank=True)
    town = serializers.PrimaryKeyRelatedField(queryset=Town.objects.all())
    phone = serializers.CharField(max_length=50, required=False, allow_blank=True)
    email = serializers.EmailField(required=False, allow_blank=True)
    billing_email = serializers.EmailField(required=False, allow_blank=True)
    plan = serializers.PrimaryKeyRelatedField(queryset=Plan.objects.all())
    trial_days = serializers.IntegerField(min_value=0, max_value=90, default=DEFAULT_TRIAL_DAYS)
    titular = TitularSerializer()

    def validate(self, attrs):
        kind = attrs['kind']
        validate_organization_fields(kind, attrs)
        if attrs['plan'].organization_kind != kind:
            raise serializers.ValidationError({'plan': "Ese plan es para el otro tipo de corredora."})
        titular = attrs['titular']
        if kind == OrganizationKind.LEGAL:
            errors = {}
            if not titular.get('rut'):
                errors['rut'] = "Falta el RUT del titular."
            if not titular.get('first_name'):
                errors['first_name'] = "Falta el nombre del titular."
            if errors:
                raise serializers.ValidationError({'titular': errors})
        if not attrs.get('display_name'):
            attrs['display_name'] = (f"{attrs.get('first_names', '')} {attrs.get('last_names', '')}".strip()
                                     if kind == OrganizationKind.NATURAL else attrs.get('legal_name', ''))
        return attrs


class OrganizationUpdateSerializer(serializers.ModelSerializer):
    """Datos de la corredora, incluidos el RUT y el domicilio. El tipo cambia solo con convert-to-legal."""

    class Meta:
        model = Organization
        fields = ORGANIZATION_FIELDS
        extra_kwargs = {field: {'required': False} for field in ORGANIZATION_FIELDS}

    def validate(self, attrs):
        validate_organization_fields(self.instance.kind, attrs, self.instance)
        return attrs


class LimitsSerializer(serializers.Serializer):
    max_properties = serializers.IntegerField(min_value=0, allow_null=True, required=False)
    max_users = serializers.IntegerField(min_value=1, allow_null=True, required=False)
    max_storage_mb = serializers.IntegerField(min_value=0, allow_null=True, required=False)
    reason = serializers.CharField()

    def validate(self, attrs):
        organization = self.context['organization']
        if organization.is_natural and attrs.get('max_users') is not None:
            raise serializers.ValidationError({'max_users': "En persona natural el usuario es siempre uno: no se ajusta."})
        return attrs


class ConvertToLegalSerializer(serializers.Serializer):
    rut = serializers.CharField(validators=[rut_validator])
    legal_name = serializers.CharField(max_length=255)
    display_name = serializers.CharField(max_length=255, required=False, allow_blank=True)
    business_activity = serializers.CharField(max_length=255)
    legal_representative_name = serializers.CharField(max_length=255)
    legal_representative_rut = serializers.CharField(validators=[rut_validator])
    plan = serializers.PrimaryKeyRelatedField(queryset=Plan.objects.filter(organization_kind=OrganizationKind.LEGAL),
                                              error_messages={'does_not_exist': "Elige un plan para persona jurídica."})
    reason = serializers.CharField()

    def validate_rut(self, value):
        if Organization.objects.filter(rut=format_rut(value)).exists():
            raise serializers.ValidationError("Ya hay una corredora con ese RUT.")
        return value


class TransferOwnershipSerializer(serializers.Serializer):
    new_titular = serializers.IntegerField()
    reason = serializers.CharField()
    verification = serializers.CharField()


SUBSCRIPTION_ACTIONS = ('change-plan', 'extend-trial', 'mark-past-due', 'mark-paid', 'suspend', 'reactivate', 'cancel')


class SubscriptionActionSerializer(serializers.Serializer):
    reason = serializers.CharField()
    plan = serializers.PrimaryKeyRelatedField(queryset=Plan.objects.all(), required=False)
    until = serializers.DateField(required=False)
    next_billing_date = serializers.DateField(required=False, allow_null=True)
    # Cancelar exige escribir el nombre de la corredora (plan, 4.12): evita cancelar la equivocada.
    confirmation = serializers.CharField(required=False, allow_blank=True)


class ReasonSerializer(serializers.Serializer):
    reason = serializers.CharField()
    verification = serializers.CharField(required=False, allow_blank=True)


class TeamMemberSerializer(serializers.ModelSerializer):
    """Equipo de la corredora con lo mínimo: la consola no ve más datos de las personas."""

    full_name = serializers.SerializerMethodField()
    activated = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ('id', 'full_name', 'email', 'role', 'is_active', 'last_login', 'activated')

    def get_full_name(self, obj):
        return obj.get_full_name()

    def get_activated(self, obj):
        return obj.has_usable_password()


class PlanSerializer(serializers.ModelSerializer):
    subscriptions_count = serializers.SerializerMethodField()

    class Meta:
        model = Plan
        fields = ('id', 'code', 'name', 'organization_kind', 'price_uf', 'max_properties', 'max_users',
                  'max_storage_mb', 'includes_risk', 'is_offered', 'subscriptions_count', 'created_at', 'updated_at')
        read_only_fields = ('created_at', 'updated_at')

    def get_subscriptions_count(self, obj):
        count = getattr(obj, 'active_subscriptions', None)
        return count if count is not None else obj.subscriptions.exclude(status=SubscriptionStatus.CANCELLED).count()

    def validate(self, attrs):
        kind = attrs.get('organization_kind', getattr(self.instance, 'organization_kind', None))
        if kind == OrganizationKind.NATURAL and attrs.get('max_users') is not None:
            raise serializers.ValidationError({'max_users': "En persona natural el usuario es siempre uno: déjalo vacío."})
        if (self.instance is not None and 'organization_kind' in attrs
                and attrs['organization_kind'] != self.instance.organization_kind and self.instance.subscriptions.exists()):
            raise serializers.ValidationError({'organization_kind': "Un plan con suscripciones no cambia de tipo."})
        return attrs


class AuditEntrySerializer(serializers.ModelSerializer):
    actor = serializers.SerializerMethodField()
    organization = serializers.SerializerMethodField()

    class Meta:
        model = AuditEntry
        fields = ('id', 'created_at', 'actor', 'actor_role', 'action', 'organization', 'target_type', 'target_id',
                  'changes', 'reason', 'verification', 'ip')

    def get_actor(self, obj):
        actor = obj.actor
        return {'id': actor.id, 'email': actor.email, 'full_name': actor.get_full_name()} if actor else None

    def get_organization(self, obj):
        org = obj.organization
        return {'id': org.id, 'display_name': org.display_name} if org else None


class StaffSerializer(serializers.ModelSerializer):
    mfa_enabled = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ('id', 'email', 'first_name', 'last_name', 'platform_role', 'is_active', 'last_login', 'mfa_enabled')
        read_only_fields = ('last_login',)
        extra_kwargs = {'platform_role': {'required': True, 'allow_null': False}}

    def get_mfa_enabled(self, obj):
        try:
            return obj.staff_mfa.confirmed_at is not None
        except StaffMFA.DoesNotExist:
            return False

    def validate_email(self, value):
        email = value.strip()
        duplicates = User.objects.filter(email__iexact=email)
        if self.instance is not None:
            duplicates = duplicates.exclude(pk=self.instance.pk)
        if duplicates.exists():
            raise serializers.ValidationError("Ese correo ya está en uso en Nua.")
        return email
