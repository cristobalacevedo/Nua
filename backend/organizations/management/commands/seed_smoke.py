"""
Corredora de humo (anexos/plan-pruebas-automatizadas.md, sección 6.3).

Crea, o deja al día si ya existe, "Corredora de humo": una cuenta titular y una cartera mínima para que el
humo (backend/smoke/smoke.py y el proyecto `smoke` de Playwright) tenga qué leer. Es una propiedad
arrendada con su contrato, sus cuotas, la primera pagada, y una foto. El humo solo lee: esta corredora
es dedicada y nunca se usa con datos de clientes.

Sin suscripción, no tiene límites de plan y ve Riesgo. Volver a correrlo no duplica nada: solo cambia la
clave de la cuenta.

    docker compose exec -T backend python manage.py seed_smoke
    docker compose -f docker-compose.prod.yml exec -T backend python manage.py seed_smoke --allow-prod --password …

Con DEBUG usa la clave de desarrollo si no se indica otra. Sin DEBUG pide `--allow-prod` y una clave que
pase los validadores de Django (`--password` o la variable SMOKE_PASSWORD).
"""
import io
import os
from datetime import timedelta

from dateutil.relativedelta import relativedelta
from django.conf import settings
from django.contrib.auth import get_user_model, password_validation
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from core.models import Bank, BankAccountType, Town
from organizations.models import Organization, OrganizationKind
from organizations.testing import rut_with_dv

NAME = 'Corredora de humo'
RUT_BODY = 79999980
EMAIL = 'humo@nua.cl'
DEFAULT_PASSWORD = 'Nua-humo-clave-2026'
# Largo, para que el contrato siga vigente en un entorno donde la corredora vive años.
DURATION_MONTHS = 60


class Command(BaseCommand):
    help = 'Crea o deja al día la corredora de humo (cuenta titular y cartera mínima).'

    def add_arguments(self, parser):
        parser.add_argument('--password', default=os.getenv('SMOKE_PASSWORD'),
                            help='Clave de la cuenta de humo (por defecto SMOKE_PASSWORD; con DEBUG, la de desarrollo).')
        parser.add_argument('--allow-prod', action='store_true',
                            help='Permite correrlo sin DEBUG (en un entorno real, con una clave propia).')

    def handle(self, *args, **options):
        if not settings.DEBUG and not options['allow_prod']:
            raise CommandError('seed_smoke sin DEBUG pide --allow-prod: crea una cuenta en este entorno.')
        password = options['password'] or (DEFAULT_PASSWORD if settings.DEBUG else None)
        if not password:
            raise CommandError('Sin DEBUG la clave es obligatoria: --password o SMOKE_PASSWORD.')
        if not Town.objects.exists() or not Bank.objects.exists() or not BankAccountType.objects.exists():
            raise CommandError('Faltan los catálogos de Nua: corre antes seed_core_data.py.')

        created = seed(password, validate=not settings.DEBUG)
        verb = 'creada' if created else 'al día'
        self.stdout.write(self.style.SUCCESS(f'{NAME} {verb}: ingresa con {EMAIL}.'))


def seed(password, validate=False):
    """Crea la corredora de humo o actualiza la clave de su cuenta. Devuelve True si la creó."""
    with transaction.atomic():
        organization = Organization.objects.filter(rut=rut_with_dv(RUT_BODY)).first()
        created = organization is None
        if created:
            organization = Organization.objects.create(
                kind=OrganizationKind.LEGAL, rut=rut_with_dv(RUT_BODY), display_name=NAME,
                legal_name=f'{NAME} SpA', business_activity='Corretaje de propiedades',
                legal_representative_name='Hugo Humo', legal_representative_rut=rut_with_dv(15000021),
                street='Av. Providencia', street_number='1208', town=Town.objects.order_by('id').first())

        User = get_user_model()
        user = User.objects.filter(email__iexact=EMAIL).first()
        if user is not None and user.organization_id != organization.pk:
            raise CommandError(f'{EMAIL} ya existe en otra corredora: no se toca.')
        if user is None:
            user = User(username=EMAIL, email=EMAIL, role='MASTER', organization=organization,
                        first_name='Hugo', last_name='Humo', rut=rut_with_dv(15000021))
        if validate:
            try:
                password_validation.validate_password(password, user)
            except ValidationError as error:
                raise CommandError('La clave no pasa los validadores: ' + ' '.join(error.messages))
        user.is_active = True
        user.set_password(password)
        user.save()

        if not organization.rentals.exists():
            _portfolio(organization, user)
    return created


def _portfolio(organization, user):
    """Un propietario, un arrendatario, una propiedad arrendada con su foto y un contrato con la primera cuota pagada."""
    from people.models import Person, PersonType
    from properties.installments import build_installments
    from properties.models import Payment, Property, PropertyImage, PropertyType, Rental

    today = timezone.localdate()
    common = {
        'organization': organization, 'email': 'humo@ejemplo.cl', 'phone': '+56911111111',
        'bank': Bank.objects.order_by('id').first(), 'bank_account_type': BankAccountType.objects.order_by('id').first(),
        'account_num': '1', 'created_by': user,
    }
    landlord = Person.objects.create(type=PersonType.LANDLORD, rut=rut_with_dv(16000021), name='Lucía',
                                     surname='Propietaria Humo', **common)
    tenant = Person.objects.create(type=PersonType.TENANT, rut=rut_with_dv(17000021), name='Tomás',
                                   surname='Arrendatario Humo', **common)
    prop = Property.objects.create(
        street_name='Calle Humo', num1='100', town=Town.objects.order_by('id').first(), landlord=landlord,
        property_type=PropertyType.objects.filter(organization__isnull=True).order_by('id').first(),
        size=60, price_clp=150_000_000, agent=user, created_by=user)

    # Como RentalViewSet.perform_create: las cuotas del calendario y la propiedad deja de estar disponible.
    start = today.replace(day=1) - relativedelta(months=1)
    rental = Rental.objects.create(property=prop, tenant=tenant, price_clp=550_000,
                                   duration_months=DURATION_MONTHS, start_date=start, created_by=user)
    Payment.objects.bulk_create([
        Payment(organization_id=organization.pk, rental=rental, due_date=due_date, amount=amount)
        for due_date, amount in build_installments(start, DURATION_MONTHS, rental.price_clp)
    ])
    first = rental.payments.order_by('due_date').first()
    first.payment_date = first.due_date + timedelta(days=2)
    first.payment_method = 'Transferencia'
    first.save()
    prop.mark_available(False)
    prop.save()

    # Una foto: el humo revisa si /media/ la entrega sin sesión (DEF-19).
    PropertyImage.objects.create(property=prop, image=ContentFile(_png(), name='humo.png'), is_main=True)


def _png():
    from PIL import Image

    buffer = io.BytesIO()
    Image.new('RGB', (4, 4), (180, 90, 60)).save(buffer, format='PNG')
    return buffer.getvalue()
