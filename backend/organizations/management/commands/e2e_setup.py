"""
Datos propios para los e2e de Playwright (anexos/plan-pruebas-automatizadas.md, sección 8.1).

Cada corrida borra las corredoras de la corrida anterior y crea nuevas, con fechas relativas a hoy:

- "Corredora E2E": una cuenta por rol y una cartera determinista. Además, cuentas para los flujos que
  cambian la propia cuenta (clave, correo) y una sin activar con su enlace de activación.
- "Corredora E2E B": un registro ajeno para probar el aislamiento.
- Una corredora por situación que una prueba necesita sin pisarse con las demás (fase P5): Resumen con
  cifras conocidas, suscripción suspendida, prueba vencida, morosa y cancelada, persona natural con un
  plan sin Riesgo y el cupo de propiedades lleno, modo "solo las propias" con dos corredores y una para
  transferir la titularidad.
- Una cuenta del staff de Nua (la app la rechaza al ingresar).

Las corredoras sin suscripción no tienen límites de plan. La cartera se crea con la API de la corredora
(en proceso), así sigue las mismas reglas que un usuario: cuotas, disponibilidad y validaciones. Solo
corre con DEBUG.

    docker compose exec -T backend python manage.py e2e_setup --json   # lo usa e2e/global-setup.mjs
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
from organizations.models import Organization, OrganizationKind, Plan, PropertyAccess, Subscription, SubscriptionStatus
from organizations.testing import rut_with_dv

NAME_A = 'Corredora E2E'
NAME_B = 'Corredora E2E B'
EMAIL_DOMAIN = 'e2e.nua.cl'
DEFAULT_PASSWORD = 'Nua-E2E-clave-2026'

# Rol → (rol en Nua, nombre, apellidos, cuerpo del RUT). El titular va primero: crea la cartera.
ACCOUNTS = {
    'titular': ('MASTER', 'Teresa', 'Titular E2E', 15000001),
    'administrador': ('ADMIN', 'Andrés', 'Administrador E2E', 15000002),
    'supervisor': ('SUPERUSER', 'Sofía', 'Supervisora E2E', 15000003),
    'corredor': ('USER', 'Camilo', 'Corredor E2E', 15000004),
    'invitado': ('GUEST', 'Inés', 'Invitada E2E', 15000005),
}

# Cuentas de la Corredora E2E que una sola prueba usa y cambia (su clave o su correo), y la que se activa.
EXTRA_ACCOUNTS = {
    'clave': ('USER', 'Clara', 'Clave E2E', 15000006),
    'correo': ('USER', 'Conrado', 'Correo E2E', 15000007),
    'pendiente': ('USER', 'Paula', 'Pendiente E2E', 15000008),
}

# Corredoras de una situación: clave → (nombre, cuerpo del RUT).
SCENARIOS = {
    'resumen': ('Corredora E2E Resumen', 79999992),
    'suspendida': ('Corredora E2E Suspendida', 79999993),
    'vencida': ('Corredora E2E Prueba vencida', 79999994),
    'morosa': ('Corredora E2E Morosa', 79999995),
    'cancelada': ('Corredora E2E Cancelada', 79999996),
    'independiente': ('Corredora E2E Independiente', 79999997),
    'asignada': ('Corredora E2E Asignada', 79999998),
    'traspaso': ('Corredora E2E Traspaso', 79999999),
}
ALL_NAMES = (NAME_A, NAME_B, *(name for name, _ in SCENARIOS.values()))

# Planes propios de los e2e, con valores fijos: los de Nua se editan (en desarrollo, desde la consola) y las
# pruebas no deben depender de eso. No se ofrecen. code → campos.
PLANS = {
    'e2e-corredora': dict(name='Corredora E2E', organization_kind=OrganizationKind.LEGAL, price_uf='2.50',
                          max_properties=150, max_users=6, max_storage_mb=10240, includes_risk=True, is_offered=False),
    'e2e-independiente': dict(name='Independiente E2E', organization_kind=OrganizationKind.NATURAL, price_uf='0.80',
                              max_properties=1, max_users=None, max_storage_mb=2048, includes_risk=False,
                              is_offered=False),
}


def email_for(key):
    return f'{key}@{EMAIL_DOMAIN}'


class Command(BaseCommand):
    help = 'Crea las corredoras de los e2e (borra las de la corrida anterior). Solo con DEBUG.'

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
    """Borra las corredoras de los e2e con toda su cartera, sus cuentas, su suscripción y su historial."""
    from notices.models import Notice
    from documents.models import DocumentItem, DocumentVoid, IssuedDocument
    from people.models import Person
    from properties.models import Expense, Payment, Property, PropertyImage, PropertyType, Rental, RiskAssessment
    from reconciliation.models import BankMovement, BankStatement, ReconciledPayment

    User = get_user_model()
    organizations = list(Organization.objects.filter(display_name__in=ALL_NAMES))
    with transaction.atomic():
        for organization in organizations:
            # Las cartolas de la conciliación, con sus abonos y vínculos con las cuotas (borra también el archivo).
            for statement in BankStatement.objects.filter(organization=organization):
                statement.delete()
            RiskAssessment.objects.filter(organization=organization).delete()
            for image in PropertyImage.objects.filter(organization=organization):
                image.delete()  # borra también el archivo
            for expense in Expense.all_objects.filter(organization=organization).exclude(invoice_image=None):
                expense.invoice_image.delete(save=False)
            # Un pago registrado no se borra (properties/signals.py): primero se anula el registro.
            Payment.all_objects.filter(organization=organization).update(payment_date=None)
            for model in (Notice, DocumentVoid, DocumentItem, IssuedDocument):
                model.objects.filter(organization=organization).hard_delete()
            for model in (Expense, Payment, Rental, Property, Person, PropertyType):
                model.all_objects.filter(organization=organization).hard_delete()
            user_ids = list(User.objects.filter(organization=organization).values_list('id', flat=True))
            User.objects.filter(id__in=user_ids).delete()
            for model in (Person, Property, Rental, Payment, Expense, PropertyImage, RiskAssessment, BankStatement,
                          BankMovement, ReconciledPayment):
                model.history.filter(organization=organization).delete()
            User.history.filter(id__in=user_ids).delete()
            Subscription.history.filter(organization_id=organization.pk).delete()
            Organization.history.filter(id=organization.pk).delete()
            if organization.logo:
                organization.logo.delete(save=False)
            organization.delete()  # también su suscripción y su uso (CASCADE)
        # Cuentas de una corrida que falló a medias, sin corredora, y la del staff.
        User.objects.filter(email__iendswith=f'@{EMAIL_DOMAIN}').delete()
        Plan.objects.filter(code__in=PLANS, subscriptions__isnull=True).delete()
    return len(organizations)


def _organization(name, rut_body, kind=OrganizationKind.LEGAL, **fields):
    data = {'kind': kind, 'rut': rut_with_dv(rut_body), 'display_name': name,
            'street': 'Av. Providencia', 'street_number': '1208', 'town': Town.objects.order_by('id').first()}
    if kind == OrganizationKind.NATURAL:
        data.update(first_names='Irene', last_names='Independiente E2E')
    else:
        data.update(legal_name=f'{name} SpA', business_activity='Corretaje de propiedades',
                    legal_representative_name='Teresa Titular E2E',
                    legal_representative_rut=rut_with_dv(ACCOUNTS['titular'][3]))
    data.update(fields)
    return Organization.objects.create(**data)


def _member(organization, key, password, role, first_name, last_name, rut_body):
    email = email_for(key)
    return get_user_model().objects.create_user(
        username=email, email=email, password=password, role=role, organization=organization,
        first_name=first_name, last_name=last_name, rut=rut_with_dv(rut_body))


def _subscribe(organization, plan_code, status, **fields):
    """La suscripción en el estado pedido, sin pasar por las transiciones (es un dato de partida)."""
    now = timezone.now()
    if status == SubscriptionStatus.SUSPENDED:
        fields.setdefault('suspended_at', now)
    if status == SubscriptionStatus.CANCELLED:
        fields.setdefault('cancelled_at', now)
    return Subscription.objects.create(organization=organization, plan=Plan.objects.get(code=plan_code),
                                       status=status, status_changed_at=now, **fields)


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
        for code, fields in PLANS.items():
            Plan.objects.update_or_create(code=code, defaults=fields)
        org_a = _organization(NAME_A, 79999990)
        users = {key: _member(org_a, key, password, *spec) for key, spec in ACCOUNTS.items()}
        extra = {key: _member(org_a, key, password, *spec) for key, spec in EXTRA_ACCOUNTS.items()}
        # La cuenta por activar no tiene clave: la fija quien abre el enlace.
        extra['pendiente'].set_unusable_password()
        extra['pendiente'].save(update_fields=['password'])
        org_b = _organization(NAME_B, 79999991)
        _member(org_b, 'otra', password, 'MASTER', 'Olga', 'Titular E2E B', 15000011)
        staff = email_for('staff')
        get_user_model().objects.create_user(username=staff, email=staff, password=password,
                                             platform_role='VIEWER', first_name='Sergio', last_name='Staff E2E')

        portfolio = _portfolio(_Api(email_for('titular'), password), corredor=users['corredor'])
        other = _other_portfolio(_Api(email_for('otra'), password))
        scenarios = _scenarios(password)

    from accounts.activation import activation_link

    return {
        'password': password,
        'organization': {'id': str(org_a.public_id), 'name': NAME_A},
        'users': {key: email_for(key) for key in ACCOUNTS},
        'accounts': {key: email_for(key) for key in EXTRA_ACCOUNTS},
        'activation': activation_link(extra['pendiente']).split('#', 1)[1],
        'staff': staff,
        'other': {'email': email_for('otra'), 'organization': {'id': str(org_b.public_id), 'name': NAME_B},
                  'property': other},
        'portfolio': portfolio,
        'scenarios': scenarios,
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


def _rental(api, prop, tenant, price, months, start):
    return api.post('/api/rentals/', {
        'property': prop, 'tenant': tenant, 'price_clp': price, 'duration_months': months,
        'start_date': start.isoformat(), 'is_prorated': False,
    })['id']


def _pay(api, rental, numbers, on=None):
    """Registra las cuotas `numbers` (desde 1) del contrato, dos días después de vencer (o en la fecha `on`)."""
    installments = api.get(f'/api/payments/?rental={rental}&ordering=due_date&page_size=100')['results']
    for installment in (installments[n - 1] for n in numbers):
        paid = on or date.fromisoformat(installment['due_date']) + timedelta(days=2)
        api.patch(f"/api/payments/{installment['id']}/",
                  {'payment_date': paid.isoformat(), 'payment_method': 'Transferencia'})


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

    rental = _rental(api, rented, tomas, 650_000, 12, today.replace(day=1) - relativedelta(months=3))
    _pay(api, rental, (1, 2))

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


def _scenarios(password):
    today = timezone.localdate()
    month_start = today.replace(day=1)
    created = {}

    def scenario(key, members, kind=OrganizationKind.LEGAL, **fields):
        """La corredora y sus cuentas: miembros = {sufijo: (rol, nombre, apellidos)}; '' es el titular."""
        name, rut_body = SCENARIOS[key]
        organization = _organization(name, rut_body, kind=kind, **fields)
        users = {}
        for i, (suffix, (role, first, last)) in enumerate(members.items()):
            account = f'{key}.{suffix}' if suffix else key
            users[suffix or 'titular'] = _member(organization, account, password, role, first, last, 15100000 + i)
        created[key] = {'id': str(organization.public_id), 'name': name,
                        'users': {k: u.email for k, u in users.items()}}
        return organization, users, created[key]

    def small_portfolio(api, landlord_rut, *streets):
        catalogs = _catalogs(api)
        landlord = _person(api, '/api/landlords/', catalogs, 'Lucía', 'Dueña E2E', landlord_rut)
        return [_property(api, catalogs, landlord, street, '10', 100_000_000) for street in streets]

    # Resumen con cifras conocidas (todas las cuotas vencen el día 1):
    # - Av. Recaudo 11 (del titular): $500.000 desde hace dos meses; pagadas las cuotas de los dos meses
    #   anteriores y la de este mes (el día 1).
    # - Calle Cobro 22 (del corredor): $300.000 desde el mes pasado; pagada la del mes pasado, no la de este.
    # - Pasaje Cartera 33: disponible. Y un gasto de $40.000 el día 1.
    # Este mes se esperan $800.000 y se recaudaron $500.000; queda una cuota de $300.000 por cobrar.
    _, users, data = scenario('resumen', {'': ('MASTER', 'Rebeca', 'Resumen E2E'),
                                          'corredor': ('USER', 'Rodrigo', 'Recaudador E2E')})
    api = _Api(users['titular'].email, password)
    catalogs = _catalogs(api)
    landlord = _person(api, '/api/landlords/', catalogs, 'Raúl', 'Rentista E2E', 16100001)
    first = _person(api, '/api/tenants/', catalogs, 'Rosa', 'Puntual E2E', 17100001)
    second = _person(api, '/api/tenants/', catalogs, 'Ramón', 'Pendiente E2E', 17100002)
    own = _property(api, catalogs, landlord, 'Av. Recaudo', '11', 200_000_000)
    agents = _property(api, catalogs, landlord, 'Calle Cobro', '22', 150_000_000)
    _property(api, catalogs, landlord, 'Pasaje Cartera', '33', 120_000_000)
    api.patch(f'/api/properties/{agents}/', {'agent': str(users['corredor'].public_id)})
    paid_rental = _rental(api, own, first, 500_000, 12, month_start - relativedelta(months=2))
    _pay(api, paid_rental, (1, 2))
    _pay(api, paid_rental, (3,), on=month_start)  # la del mes
    pending_rental = _rental(api, agents, second, 300_000, 6, month_start - relativedelta(months=1))
    _pay(api, pending_rental, (1,))
    api.post('/api/expenses/', {'property': own, 'description': 'Mantención de la caldera',
                                'category': 'Mantenimiento', 'amount': 40_000, 'date': month_start.isoformat()})
    data['rentals'] = {'paid': paid_rental, 'pending': pending_rental}
    data['agent'] = str(users['corredor'].public_id)

    # Suscripción suspendida (solo lectura): titular y corredor, con una propiedad que mirar.
    organization, users, _ = scenario('suspendida', {'': ('MASTER', 'Susana', 'Suspendida E2E'),
                                                     'corredor': ('USER', 'Simón', 'Suspendido E2E')})
    small_portfolio(_Api(users['titular'].email, password), 16200001, 'Calle Quieta')
    _subscribe(organization, 'e2e-corredora', SubscriptionStatus.SUSPENDED, status_reason='Pago vencido (e2e)')

    # Prueba vencida hace tres días (también solo lectura).
    organization, users, _ = scenario('vencida', {'': ('MASTER', 'Valeria', 'Vencida E2E')})
    small_portfolio(_Api(users['titular'].email, password), 16300001, 'Calle Plazo')
    _subscribe(organization, 'e2e-corredora', SubscriptionStatus.TRIAL, trial_ends_at=today - timedelta(days=3))

    # Pago pendiente: acceso completo; el aviso solo lo ven titular y administradores. Dos propiedades y
    # dos usuarios para comparar con Plan y uso.
    organization, users, _ = scenario('morosa', {'': ('MASTER', 'Mónica', 'Morosa E2E'),
                                                 'corredor': ('USER', 'Mateo', 'Moroso E2E')})
    small_portfolio(_Api(users['titular'].email, password), 16400001, 'Calle Deuda', 'Calle Abono')
    _subscribe(organization, 'e2e-corredora', SubscriptionStatus.PAST_DUE)

    # Cancelada: no entra.
    organization, _, _ = scenario('cancelada', {'': ('MASTER', 'Carmen', 'Cancelada E2E')})
    _subscribe(organization, 'e2e-corredora', SubscriptionStatus.CANCELLED, status_reason='Pidió la baja (e2e)')

    # Persona natural con un plan sin Riesgo y un cupo de una propiedad, ya usado.
    organization, users, _ = scenario('independiente', {'': ('MASTER', 'Irene', 'Independiente E2E')},
                                      kind=OrganizationKind.NATURAL)
    small_portfolio(_Api(users['titular'].email, password), 16500001, 'Calle Única')
    _subscribe(organization, 'e2e-independiente', SubscriptionStatus.ACTIVE)

    # Modo "solo las propias": cada corredor tiene una propiedad con su propietario.
    _, users, data = scenario('asignada', {'': ('MASTER', 'Amanda', 'Asignadora E2E'),
                                           'a': ('USER', 'Ana', 'Corredora A E2E'),
                                           'b': ('USER', 'Bruno', 'Corredor B E2E')},
                              property_access=PropertyAccess.ASSIGNED)
    api = _Api(users['titular'].email, password)
    catalogs = _catalogs(api)
    data['properties'], data['landlords'] = {}, {}
    for i, suffix in enumerate(('a', 'b')):
        landlord = _person(api, '/api/landlords/', catalogs, f'Dueño {suffix.upper()}', 'Asignado E2E', 16600001 + i)
        prop = _property(api, catalogs, landlord, f'Calle Corredor {suffix.upper()}', '5', 110_000_000)
        api.patch(f'/api/properties/{prop}/', {'agent': str(users[suffix].public_id)})
        data['properties'][suffix], data['landlords'][suffix] = prop, landlord

    # Transferir la titularidad: el titular se la pasa al administrador.
    scenario('traspaso', {'': ('MASTER', 'Tatiana', 'Traspaso E2E'),
                          'admin': ('ADMIN', 'Alberto', 'Heredero E2E')})
    return created
