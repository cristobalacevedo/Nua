"""
Ayudantes para los tests: corredoras y usuarios miembros. La API de la corredora exige que el usuario
pertenezca a una (IsOrganizationMember), así que los tests crean sus usuarios con make_member().
"""
from itertools import count

from django.contrib.auth import get_user_model

from core.models import Region, Town
from .models import Organization, OrganizationKind

_ruts = count(77000001)


def rut_with_dv(body: int) -> str:
    """RUT válido en formato canónico ("77.000.001-K") a partir de su cuerpo."""
    total, factor = 0, 2
    for digit in reversed(str(body)):
        total += int(digit) * factor
        factor = 2 if factor == 7 else factor + 1
    dv = 11 - total % 11
    dv = '0' if dv == 11 else 'K' if dv == 10 else str(dv)
    return f"{body:,}".replace(',', '.') + f"-{dv}"


def default_town():
    town = Town.objects.order_by('id').first()
    if town is None:
        region = Region.objects.create(name='Región Metropolitana de Santiago')
        town = Town.objects.create(name='Providencia', region=region)
    return town


def make_organization(name='Corredora de prueba', kind=OrganizationKind.LEGAL, **fields):
    data = {
        'kind': kind,
        'rut': rut_with_dv(next(_ruts)),
        'display_name': name,
        'street': 'Av. Providencia',
        'street_number': '1208',
        'town': default_town(),
    }
    if kind == OrganizationKind.NATURAL:
        data.update(first_names='Marcela', last_names='Tapia Godoy')
    else:
        data.update(legal_name=f'{name} SpA', business_activity='Corretaje de propiedades',
                    legal_representative_name='Carla Fuentes', legal_representative_rut=rut_with_dv(12345670))
    data.update(fields)
    return Organization.objects.create(**data)


def email_for(username):
    """Se ingresa con el correo, que es obligatorio: los tests que no lo indican usan uno ficticio."""
    return f'{username}@ejemplo.cl'


def make_member(organization, username, role='USER', password='Cl4ve!segura', **fields):
    fields.setdefault('email', email_for(username))
    return get_user_model().objects.create_user(
        username=username, password=password, role=role, organization=organization, **fields)


DEFAULT_NAME = 'Corredora de prueba'


def default_organization():
    """La corredora de los tests que no prueban el aislamiento: una por test (se crea la primera vez)."""
    return Organization.objects.filter(display_name=DEFAULT_NAME).order_by('id').first() or make_organization(DEFAULT_NAME)


def create_member(username, password=None, **fields):
    """Como User.objects.create_user, pero en la corredora de prueba (salvo que se indique otra) y con correo."""
    fields.setdefault('organization', default_organization())
    if not fields.get('email'):
        fields['email'] = email_for(username)
    return get_user_model().objects.create_user(username=username, password=password, **fields)


def create_superuser_member(username, password=None, **fields):
    """Como User.objects.create_superuser, pero en la corredora de prueba y con correo."""
    fields.setdefault('organization', default_organization())
    if not fields.get('email'):
        fields['email'] = email_for(username)
    return get_user_model().objects.create_superuser(username=username, password=password, **fields)


_plan_codes = count(1)


def make_plan(kind=OrganizationKind.LEGAL, **fields):
    """Un plan de prueba: sin límites ni Riesgo, salvo lo que se indique."""
    from .models import Plan

    number = next(_plan_codes)
    data = {'code': f'plan-prueba-{number}', 'name': f'Plan {number}', 'organization_kind': kind, 'price_uf': 1}
    data.update(fields)
    return Plan.objects.create(**data)


def subscribe(organization, plan=None, status='active', **fields):
    """
    Suscribe la corredora a un plan (uno sin límites si no se indica). Los tests que no prueban la
    suscripción no la necesitan: sin suscripción, la corredora tiene acceso completo y sin límites.
    """
    from datetime import timedelta

    from django.utils import timezone

    from .models import Subscription

    plan = plan or make_plan(kind=organization.kind, includes_risk=True)
    if status == 'trial':
        fields.setdefault('trial_ends_at', timezone.localdate() + timedelta(days=30))
    return Subscription.objects.create(organization=organization, plan=plan, status=status,
                                       status_changed_at=timezone.now(), **fields)
