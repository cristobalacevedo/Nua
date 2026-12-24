"""
Retención tras cancelar (anexos/plan-consola-plataforma.md, sección 5.3; B20; Ley 21.719).

Una corredora cancelada tiene ORGANIZATION_RETENTION_DAYS (90 por defecto) para exportar sus datos.
Después, `manage.py purge_organization` suprime lo que no hay que conservar, en una transacción y con
una entrada en la auditoría. Qué se borra y qué se conserva es PROVISIONAL hasta cerrar la decisión 6
del plan con el docente guía:

- Se borra: lo que la corredora ya había eliminado (eliminación lógica, core/soft_delete.py), las evaluaciones
  de riesgo (ingresos y antecedentes de postulantes), las fotos, las boletas (el archivo; el gasto queda), las cartolas de la conciliación con sus abonos (traen RUT y
  nombres de terceros; las cuotas que pagaron siguen pagadas), las personas sin contratos ni propiedades y el historial de
  cambios (simple_history) de la cartera, las cuentas y la corredora, que guarda copias de esos datos.
- Se anonimiza: el contacto y la cuenta bancaria de las personas que quedan (correo, teléfono, número
  de cuenta) y las cuentas de usuario (correo ficticio, sin nombre, RUT ni clave, desactivadas).
- Se conserva: contratos, cuotas, gastos, propiedades, comprobantes y liquidaciones, con el nombre y el RUT de las partes, como
  tratamiento necesario para cumplir obligaciones legales (art. 13 de la Ley 21.719); y la identidad de
  la corredora (RUT, nombres o razón social), cliente de Nua para su facturación.

Los archivos se borran recién al confirmar la transacción: si algo falla, no se pierde nada.
"""
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.storage import default_storage
from django.db import transaction
from django.utils import timezone

from .models import SubscriptionStatus
from .rls import organization_context
from .usage import compute_usage


class PurgeNotAllowed(Exception):
    """La corredora no se puede suprimir (no está cancelada, sigue en el plazo o ya se suprimió)."""


def purge_available_on(organization):
    """Desde cuándo se puede suprimir (None si no está cancelada)."""
    subscription = organization.subscription_or_none
    if subscription is None or subscription.status != SubscriptionStatus.CANCELLED or subscription.cancelled_at is None:
        return None
    return subscription.cancelled_at + timedelta(days=settings.ORGANIZATION_RETENTION_DAYS)


def check_purgeable(organization, now=None):
    now = now or timezone.now()
    if organization.purged_at is not None:
        raise PurgeNotAllowed(f"Sus datos ya se suprimieron el {timezone.localdate(organization.purged_at):%d-%m-%Y}.")
    available_on = purge_available_on(organization)
    if available_on is None:
        raise PurgeNotAllowed("Solo se suprimen los datos de una corredora con la suscripción cancelada.")
    if now < available_on:
        raise PurgeNotAllowed(f"Todavía está en el plazo para exportar: termina el "
                              f"{timezone.localdate(available_on):%d-%m-%Y}.")


def _querysets(organization):
    from documents.models import IssuedDocument
    from people.models import Person
    from properties.models import Expense, Payment, Property, PropertyImage, Rental, RiskAssessment
    from reconciliation.models import BankStatement

    persons = Person.objects.filter(organization=organization)
    return {
        'persons': persons,
        'detached_persons': persons.exclude(pk__in=Property.objects.filter(organization=organization).values('landlord'))
        .exclude(pk__in=Rental.objects.filter(organization=organization).values('tenant'))
        .exclude(pk__in=IssuedDocument.objects.filter(organization=organization, landlord__isnull=False)
                 .values('landlord')),
        'risk_assessments': RiskAssessment.objects.filter(organization=organization),
        'images': PropertyImage.objects.filter(organization=organization),
        'invoices': Expense.objects.filter(organization=organization).exclude(invoice_image='').exclude(invoice_image__isnull=True),
        'statements': BankStatement.objects.filter(organization=organization),
        'properties': Property.objects.filter(organization=organization),
        'rentals': Rental.objects.filter(organization=organization),
        'payments': Payment.objects.filter(organization=organization),
        'expenses': Expense.objects.filter(organization=organization),
        'users': get_user_model().objects.filter(organization=organization),
    }


def purge_summary(organization):
    """Lo que haría la supresión, en cifras (para revisar antes de confirmar)."""
    with organization_context(organization):
        qs = _querysets(organization)
        detached = qs['detached_persons'].count()
        return {
            'risk_assessments_deleted': qs['risk_assessments'].count(),
            'photos_deleted': qs['images'].count(),
            'invoices_deleted': qs['invoices'].count(),
            'statements_deleted': qs['statements'].count(),
            'people_deleted': detached,
            'people_anonymized': qs['persons'].count() - detached,
            'users_anonymized': qs['users'].count(),
            'properties_kept': qs['properties'].count(),
            'rentals_kept': qs['rentals'].count(),
            'payments_kept': qs['payments'].count(),
            'expenses_kept': qs['expenses'].count(),
        }


def purge_organization(organization, *, reason, now=None):
    """Suprime los datos de una corredora cancelada que cumplió el plazo. Devuelve el resumen."""
    from backoffice import audit
    from people.models import Person
    from properties.models import Expense, Payment, Property, PropertyImage, Rental, RiskAssessment
    from reconciliation.models import BankMovement, BankStatement, ReconciledPayment

    now = now or timezone.now()
    check_purgeable(organization, now)
    audit.require_justification(audit.ORGANIZATION_PURGE, reason)
    User = get_user_model()
    files = []

    with transaction.atomic(), organization_context(organization):
        summary = purge_summary(organization)
        qs = _querysets(organization)

        # Lo ya eliminado, de los hijos a los padres. Nunca tiene pagos registrados ni comprobantes.
        for expense in Expense.all_objects.filter(organization=organization, deleted_at__isnull=False):
            files.append(expense.invoice_image.name)
        for model in (Payment, Rental, Expense, Property, Person):
            model.all_objects.filter(organization=organization, deleted_at__isnull=False).hard_delete()
        qs['risk_assessments'].delete()
        for image in qs['images']:
            files.append(image.image.name)
            image.defer_file_deletion = True
            image.delete()
        for expense in qs['invoices']:
            files.append(expense.invoice_image.name)
            expense.invoice_image = None
            expense.save(update_fields=['invoice_image', 'file_size'])
        for statement in qs['statements']:
            files.append(statement.file.name)
            statement.defer_file_deletion = True
            statement.delete()  # con sus abonos y los vínculos con las cuotas
        Person.objects.filter(pk__in=list(qs['detached_persons'].values_list('pk', flat=True))).hard_delete()
        qs['persons'].update(email='', email_index='', phone='', account_num='')

        user_ids = list(qs['users'].values_list('pk', flat=True))
        for user in User.objects.filter(pk__in=user_ids):
            user.email = user.username = f'eliminado-{user.pk}@nua.invalid'
            user.first_name = user.last_name = user.rut = ''
            user.is_active = False
            user.set_unusable_password()
            user.save()

        if organization.logo:
            files.append(organization.logo.name)
        organization.logo = None
        organization.logo_size = 0
        organization.phone = organization.email = organization.billing_email = organization.bank_account_number = ''
        organization.bank = organization.bank_account_type = None
        organization.purged_at = now
        organization.save()

        # El historial de cambios guarda copias de todo lo anterior: también se suprime.
        for model in (Person, Property, Rental, Payment, Expense, PropertyImage, RiskAssessment, BankStatement,
                      BankMovement, ReconciledPayment):
            model.history.filter(organization=organization).delete()
        User.history.filter(id__in=user_ids).delete()
        type(organization).history.filter(id=organization.pk).delete()

        compute_usage(organization, now=now)
        audit.record(audit.ORGANIZATION_PURGE, organization=organization, target=organization, changes=summary,
                     reason=reason)
        transaction.on_commit(lambda: [default_storage.delete(name) for name in files if name])
    return summary
