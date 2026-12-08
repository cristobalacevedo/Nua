"""
Datos propios para los e2e de Playwright (anexos/plan-pruebas-automatizadas.md, sección 8.1).

Cada corrida borra la corredora de la corrida anterior y crea una nueva: "Corredora E2E" con una cuenta
por rol y una cartera determinista (fechas relativas a hoy), más "Corredora E2E B" con un registro para
probar el aislamiento. Sin suscripción, ninguna de las dos tiene límites de plan. La cartera se crea con
la API de la corredora (en proceso), así sigue las mismas reglas que un usuario: cuotas, disponibilidad
y validaciones. Solo corre con DEBUG.

    docker compose exec -T backend python manage.py e2e_setup --json   # lo usa e2e/global-setup.ts
    docker compose exec -T backend python manage.py e2e_setup --cleanup-only
"""
import json
import os
from datetime import date, timedelta

from dateutil.relativedelta import relativedelta
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from core.models import Bank, BankAccountType, Town
from organizations.models import Organization, OrganizationKind
from organizations.testing import rut_with_dv

NAME_A = 'Corredora E2E'
NAME_B = 'Corredora E2E B'
EMAIL_DOMAIN = 'e2e.nua.cl'
DEFAULT_PASSWORD = 'Nua-E2E-clave-2026'

# Rol → (correo, nombre, apellidos, cuerpo del RUT). El titular va primero: crea la cartera.
ACCOUNTS = {
    'titular': ('MASTER', 'Teresa', 'Titular E2E', 15000001),
    'administrador': ('ADMIN', 'Andrés', 'Administrador E2E', 15000002),
    'supervisor': ('SUPERUSER', 'Sofía', 'Supervisora E2E', 15000003),
    'corredor': ('USER', 'Camilo', 'Corredor E2E', 15000004),
    'invitado': ('GUEST', 'Inés', 'Invitada E2E', 15000005),
}


def email_for(key):
    return f'{key}@{EMAIL_DOMAIN}'


class Command(BaseCommand):
    help = 'Crea la corredora de los e2e (borra la de la corrida anterior). Solo con DEBUG.'

    def add_arguments(self, parser):
        parser.add_argument('--json', action='store_true', help='Escribe las credenciales y los ids en JSON.')
        parser.add_argument('--cleanup-only', action='store_true', help='Solo borra las corredoras de los e2e.')
        parser.add_argument('--password', default=os.getenv('E2E_SETUP_PASSWORD', DEFAULT_PASSWORD),
                            help='Clave de todas las cuentas (por defecto E2E_SETUP_PASSWORD o la de desarrollo).')

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError('e2e_setup solo corre con DEBUG: crea cuentas con una clave conocida.')

        removed = cleanup()
        if options['cleanup_only']:
            self.stdout.write(f'Corredoras de los e2e borradas: {removed}.')
            return

        data = create(options['password'])
        if options['json']:
            self.stdout.write(json.dumps(data, ensure_ascii=False))
        else:
            self.stdout.write(self.style.SUCCESS(
                f"{NAME_A} lista: ingresa con {data['users']['titular']} y la clave indicada."))


def cleanup():
    """Borra las corredoras de los e2e con toda su cartera, sus cuentas y su historial."""
    from people.models import Person
    from properties.models import Expense, Payment, Property, PropertyImage, PropertyType, Rental, RiskAssessment

    User = get_user_model()
    organizations = list(Organization.objects.filter(display_name__in=(NAME_A, NAME_B)))
    with transaction.atomic():
        for organization in organizations:
            RiskAssessment.objects.filter(organization=organization).delete()
            for image in PropertyImage.objects.filter(organization=organization):
                image.delete()  # borra también el archivo
            for expense in Expense.objects.filter(organization=organization):
                expense.delete()
            # Un pago registrado no se borra (properties/signals.py): primero se anula el registro.
            Payment.objects.filter(organization=organization).update(payment_date=None)
            Payment.objects.filter(organization=organization).delete()
            Rental.objects.filter(organization=organization).delete()
            Property.objects.filter(organization=organization).delete()
            Person.objects.filter(organization=organization).delete()
            PropertyType.objects.filter(organization=organization).delete()
            user_ids = list(User.objects.filter(organization=organization).values_list('id', flat=True))
            User.objects.filter(id__in=user_ids).delete()
            for model in (Person, Property, Rental, Payment, Expense, PropertyImage, RiskAssessment):
                model.history.filter(organization=organization).delete()
            User.history.filter(id__in=user_ids).delete()
            Organization.history.filter(id=organization.pk).delete()
            organization.delete()
        # Cuentas de una corrida que falló a medias, sin corredora.
        User.objects.filter(email__iendswith=f'@{EMAIL_DOMAIN}').delete()
    return len(organizations)


def _organization(name, rut_body):
    return Organization.objects.create(
        kind=OrganizationKind.LEGAL, rut=rut_with_dv(rut_body), display_name=name, legal_name=f'{name} SpA',
        business_activity='Corretaje de propiedades', legal_representative_name='Teresa Titular E2E',
        legal_representative_rut=rut_with_dv(ACCOUNTS['titular'][3]),
        street='Av. Providencia', street_number='1208', town=Town.objects.order_by('id').first())


def _member(organization, key, password, role, first_name, last_name, rut_body):
    email = email_for(key)
    return get_user_model().objects.create_user(
        username=email, email=email, password=password, role=role, organization=organization,
        first_name=first_name, last_name=last_name, rut=rut_with_dv(rut_body))


class _Api:
    """La API de la corredora en proceso, con el token de una cuenta (las mismas reglas que la app)."""

    def __init__(self, email, password):
        from rest_framework.test import APIClient

        self.client = APIClient(SERVER_NAME='localhost')
        response = self.client.post('/api/auth/login/', {'email': email, 'password': password}, format='json')
        if response.status_code != 200:
            raise CommandError(f'No se pudo ingresar como {email}: {response.status_code} {response.content!r}')
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")

    def _check(self, response, path):
        if response.status_code >= 400:
            raise CommandError(f'{path}: {response.status_code} {response.content.decode()[:500]}')
        return response.data

    def get(self, path):
        return self._check(self.client.get(path), path)

    def post(self, path, data):
        return self._check(self.client.post(path, data, format='json'), path)

    def patch(self, path, data):
        return self._check(self.client.patch(path, data, format='json'), path)


def create(password):
    if not Town.objects.exists() or not Bank.objects.exists() or not BankAccountType.objects.exists():
        raise CommandError('Faltan los catálogos de Nua: corre antes seed_core_data.py.')

    # Todo o nada: si la cartera falla a medias, no queda una corredora incompleta.
    with transaction.atomic():
        org_a = _organization(NAME_A, 79999990)
        users = {key: _member(org_a, key, password, *spec) for key, spec in ACCOUNTS.items()}
        org_b = _organization(NAME_B, 79999991)
        _member(org_b, 'otra', password, 'MASTER', 'Olga', 'Titular E2E B', 15000011)

        portfolio = _portfolio(_Api(email_for('titular'), password), corredor=users['corredor'])
        other = _other_portfolio(_Api(email_for('otra'), password))
    return {
        'password': password,
        'organization': {'id': str(org_a.public_id), 'name': NAME_A},
        'users': {key: email_for(key) for key in ACCOUNTS},
        'other': {'email': email_for('otra'), 'organization': {'id': str(org_b.public_id), 'name': NAME_B},
                  'property': other},
        'portfolio': portfolio,
    }


def _catalogs(api):
    first = lambda data: (data if isinstance(data, list) else data['results'])[0]['id']  # noqa: E731
    return {
        'bank': first(api.get('/api/banks/')),
        'bank_account_type': first(api.get('/api/bank-account-types/')),
        'town': Town.objects.order_by('id').first().pk,
        'property_type': first(api.get('/api/property-types/')),
    }


def _person(api, path, catalogs, name, surname, rut_body):
    return api.post(path, {
        'rut': rut_with_dv(rut_body), 'name': name, 'surname': surname,
        'email': f'persona.{rut_body}@ejemplo.cl', 'phone': '+56911111111',
        'bank': catalogs['bank'], 'bank_account_type': catalogs['bank_account_type'], 'account_num': str(rut_body),
    })['id']


def _property(api, catalogs, landlord, street, number, price_clp):
    return api.post('/api/properties/', {
        'street_name': street, 'num1': number, 'town': catalogs['town'], 'landlord': landlord,
        'property_type': catalogs['property_type'], 'size': 60, 'price_clp': price_clp,
    })['id']


def _portfolio(api, corredor):
    """
    Cartera de la corredora E2E, relativa a hoy:
    - dos propietarios y dos arrendatarios (uno sin contrato);
    - tres propiedades: una arrendada, una a cargo del corredor y una disponible;
    - un contrato de 12 meses que partió hace tres meses, con las dos primeras cuotas pagadas y las
      siguientes vencidas o por vencer;
    - un gasto de hace diez días.
    """
    today = timezone.localdate()
    catalogs = _catalogs(api)
    lorena = _person(api, '/api/landlords/', catalogs, 'Lorena', 'Propietaria E2E', 16000001)
    pedro = _person(api, '/api/landlords/', catalogs, 'Pedro', 'Propietario E2E', 16000002)
    tomas = _person(api, '/api/tenants/', catalogs, 'Tomás', 'Arrendatario E2E', 17000001)
    valentina = _person(api, '/api/tenants/', catalogs, 'Valentina', 'Arrendataria E2E', 17000002)

    rented = _property(api, catalogs, lorena, 'Av. Libro', '101', 180_000_000)
    assigned = _property(api, catalogs, lorena, 'Calle Tinta', '202', 150_000_000)
    available = _property(api, catalogs, pedro, 'Pasaje Papel', '303', 120_000_000)
    api.patch(f'/api/properties/{assigned}/', {'agent': str(corredor.public_id)})

    start = today.replace(day=1) - relativedelta(months=3)
    rental = api.post('/api/rentals/', {
        'property': rented, 'tenant': tomas, 'price_clp': 650_000, 'duration_months': 12,
        'start_date': start.isoformat(), 'is_prorated': False,
    })['id']
    installments = api.get(f'/api/payments/?rental={rental}&ordering=due_date&page_size=100')['results']
    for installment in installments[:2]:
        due = date.fromisoformat(installment["due_date"])
        api.patch(f"/api/payments/{installment['id']}/",
                  {'payment_date': (due + timedelta(days=2)).isoformat(), 'payment_method': 'Transferencia'})

    expense = api.post('/api/expenses/', {
        'property': rented, 'description': 'Cambio de llave del baño', 'category': 'Mantenimiento',
        'amount': 85_000, 'date': (today - timedelta(days=10)).isoformat(),
    })['id']
    return {
        'landlords': {'lorena': lorena, 'pedro': pedro},
        'tenants': {'tomas': tomas, 'valentina': valentina},
        'properties': {'rented': rented, 'assigned': assigned, 'available': available},
        'rental': rental,
        'expense': expense,
    }


def _other_portfolio(api):
    """Un propietario y una propiedad en la otra corredora: un registro ajeno para el aislamiento."""
    catalogs = _catalogs(api)
    landlord = _person(api, '/api/landlords/', catalogs, 'Octavio', 'Ajeno E2E', 18000001)
    return _property(api, catalogs, landlord, 'Calle Ajena', '404', 99_000_000)
