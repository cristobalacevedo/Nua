"""Fase 7 del plan de la consola: retención tras cancelar y `purge_organization` (sección 5.3, B20)."""
from datetime import timedelta
from io import StringIO
from unittest import mock

from django.core.management import CommandError, call_command
from django.test import TestCase, override_settings
from django.utils import timezone

from backoffice.audit import MissingJustification
from backoffice.models import AuditEntry
from core.encryption import blind_index
from people.models import Person
from properties.models import Expense, Payment, Property, PropertyImage, Rental, RiskAssessment
from reconciliation.models import BankMovement, BankStatement
from .models import Organization, Subscription, SubscriptionStatus
from .retention import PurgeNotAllowed, purge_organization
from .testing import make_member, make_organization, make_plan
from .tests_isolation import build_portfolio


@override_settings(ORGANIZATION_RETENTION_DAYS=90)
class RetentionTests(TestCase):
    def setUp(self):
        self.org = make_organization('Fuentes Propiedades', phone='+56 2 2345 6789', email='contacto@fuentes.cl')
        self.data = build_portfolio(self.org, 'f')
        self.data['expense'].invoice_image = 'expenses/boleta.jpg'
        self.data['expense'].save()
        bank = self.data['tenant'].bank
        self.applicant = Person.objects.create(organization=self.org, rut='9.876.543-3', name='Postulante', surname='X',
                                               type='tenant', email='p@ejemplo.cl', phone='+56933333333', bank=bank,
                                               bank_account_type=self.data['tenant'].bank_account_type, account_num='9')
        self.titular = make_member(self.org, 'titular', role='MASTER', first_name='Carla', rut='12.345.678-5')
        self.other = make_organization('Otra corredora')
        self.other_data = build_portfolio(self.other, 'o', ruts=('13.456.789-9', '7.654.321-6'), rol_sii='0002-002')
        self.plan = make_plan()

    def set_status(self, status, cancelled_at=None):
        Subscription.objects.update_or_create(organization=self.org, defaults={
            'plan': self.plan, 'status': status, 'cancelled_at': cancelled_at, 'status_changed_at': timezone.now()})
        self.org = Organization.objects.get(pk=self.org.pk)

    def cancel(self, days_ago):
        self.set_status(SubscriptionStatus.CANCELLED, timezone.now() - timedelta(days=days_ago))

    def purge(self, reason='Fin del plazo de 90 días tras cancelar'):
        with mock.patch('organizations.retention.default_storage') as storage, \
                self.captureOnCommitCallbacks(execute=True):
            summary = purge_organization(self.org, reason=reason)
        return summary, storage

    def test_only_cancelled_organizations_after_the_period(self):
        with self.assertRaisesMessage(PurgeNotAllowed, "cancelada"):
            purge_organization(self.org, reason='x')
        self.set_status(SubscriptionStatus.ACTIVE)
        with self.assertRaises(PurgeNotAllowed):
            purge_organization(self.org, reason='x')
        self.cancel(days_ago=30)
        with self.assertRaisesMessage(PurgeNotAllowed, "plazo para exportar"):
            purge_organization(self.org, reason='x')

    def test_reason_is_required(self):
        self.cancel(days_ago=91)
        with self.assertRaises(MissingJustification):
            purge_organization(self.org, reason=' ')
        self.assertTrue(RiskAssessment.objects.filter(organization=self.org).exists())

    def test_purge_deletes_and_anonymizes_what_is_not_kept(self):
        self.cancel(days_ago=91)
        rut = self.org.rut
        summary, storage = self.purge()
        self.assertEqual(summary['people_deleted'], 1)  # el postulante, sin contratos ni propiedades
        self.assertEqual(summary['rentals_kept'], 1)

        self.assertFalse(RiskAssessment.objects.filter(organization=self.org).exists())
        self.assertFalse(PropertyImage.objects.filter(organization=self.org).exists())
        self.assertFalse(Person.objects.filter(pk=self.applicant.pk).exists())
        expense = Expense.objects.get(pk=self.data['expense'].pk)
        self.assertFalse(expense.invoice_image)
        deleted = {call.args[0] for call in storage.delete.call_args_list}
        self.assertEqual(deleted, {'properties/f.jpg', 'expenses/boleta.jpg', 'statements/f.csv'})
        # Las cartolas traen RUT y nombres de terceros: se borran con sus abonos (RF07).
        self.assertEqual(summary['statements_deleted'], 1)
        self.assertFalse(BankStatement.objects.filter(organization=self.org).exists())
        self.assertFalse(BankMovement.objects.filter(organization=self.org).exists())
        self.assertFalse(BankMovement.history.filter(organization=self.org).exists())

        # Los contratos y cuotas quedan, con el nombre y el RUT de las partes, sin su contacto.
        self.assertTrue(Rental.objects.filter(pk=self.data['rental'].pk).exists())
        self.assertTrue(Payment.objects.filter(pk=self.data['payment'].pk).exists())
        tenant = Person.objects.get(pk=self.data['tenant'].pk)
        self.assertEqual((tenant.rut, tenant.name), ('12.345.678-5', 'Arrendatario f'))
        self.assertEqual((tenant.email, tenant.phone, tenant.account_num), ('', '', ''))

        self.titular.refresh_from_db()
        self.assertFalse(self.titular.is_active)
        self.assertFalse(self.titular.has_usable_password())
        self.assertEqual((self.titular.email, self.titular.first_name, self.titular.rut),
                         (f'eliminado-{self.titular.pk}@nua.invalid', '', ''))

        self.org.refresh_from_db()
        self.assertIsNotNone(self.org.purged_at)
        self.assertEqual((self.org.phone, self.org.email), ('', ''))
        self.assertEqual(self.org.rut, rut)  # la identidad de la corredora se conserva

        # El historial de cambios ya no guarda copias de lo suprimido.
        self.assertFalse(Person.history.filter(organization=self.org, email_index=blind_index('f@ejemplo.cl')).exists())
        self.assertFalse(type(self.titular).history.filter(id=self.titular.pk, first_name='Carla').exists())
        self.assertNotIn('contacto@fuentes.cl', [h.email for h in type(self.org).history.filter(id=self.org.pk)])

        entry = AuditEntry.objects.get(action='organization.purge')
        self.assertEqual((entry.organization_id, entry.reason, entry.actor_id),
                         (self.org.pk, 'Fin del plazo de 90 días tras cancelar', None))
        self.assertEqual(entry.changes['people_deleted'], 1)

        # La otra corredora no se toca, y no se suprime dos veces.
        self.assertEqual(RiskAssessment.objects.filter(organization=self.other).count(), 1)
        self.assertEqual(Person.objects.get(pk=self.other_data['tenant'].pk).email, 'o@ejemplo.cl')
        with self.assertRaisesMessage(PurgeNotAllowed, "ya se suprimieron"):
            purge_organization(self.org, reason='otra vez')

    def test_command_only_shows_without_confirmation(self):
        self.cancel(days_ago=91)
        out = StringIO()
        call_command('purge_organization', str(self.org.pk), reason='x', stdout=out)
        self.assertIn("Evaluaciones de riesgo que se borran: 1", out.getvalue())
        self.assertIn("Nada cambió", out.getvalue())
        self.assertTrue(RiskAssessment.objects.filter(organization=self.org).exists())

        with mock.patch('organizations.retention.default_storage'), self.captureOnCommitCallbacks(execute=True):
            call_command('purge_organization', self.org.rut, reason='Fin del plazo', confirm='fuentes propiedades',
                         stdout=StringIO())
        self.assertFalse(RiskAssessment.objects.filter(organization=self.org).exists())
        with self.assertRaisesMessage(CommandError, "ya se suprimieron"):
            call_command('purge_organization', str(self.org.pk), stdout=StringIO())

    def test_untouched_counts_for_properties(self):
        self.cancel(days_ago=120)
        self.purge()
        self.assertEqual(Property.objects.filter(organization=self.org).count(), 1)
