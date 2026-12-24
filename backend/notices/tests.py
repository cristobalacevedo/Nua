"""Recordatorios al arrendatario, avisos de atraso al corredor y la tarea diaria (RF12)."""
from datetime import date, datetime, timedelta, timezone as tz
from decimal import Decimal
from io import StringIO
from unittest import mock
from zoneinfo import ZoneInfo

from django.core import mail
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, TestCase, override_settings, tag
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from core.management.commands.daily import seconds_until_next_run
from core.models import Notification
from organizations.testing import make_member, make_organization, make_plan, subscribe
from organizations.tests_isolation import build_portfolio
from properties.models import Payment, Rental

from .models import Notice
from .services import send_notices

NOW = datetime(2026, 12, 2, 12, 0, tzinfo=tz.utc)
TODAY = date(2026, 12, 2)


@override_settings(EMAIL_HOST='smtp.prueba.cl', DEFAULT_FROM_EMAIL='avisos@nua.cl', FRONTEND_URL='https://nua.cl')
class NoticesCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = make_organization('Corredora avisos', email='hola@avisos.cl', remind_tenants=True)
        cls.titular = make_member(cls.org, 'av-titular', role='MASTER', first_name='Carla')
        cls.agent = make_member(cls.org, 'av-corredor', role='USER', first_name='Beto')
        cls.portfolio = build_portfolio(cls.org, 'a', agent=cls.agent)
        cls.rental = cls.portfolio['rental']
        Payment.objects.all().hard_delete()
        Rental.objects.update(end_date=date(2028, 1, 1))  # lejos: aquí no se avisa que termina
        cls.tenant = cls.portfolio['tenant']

    def setUp(self):
        clock = mock.patch('django.utils.timezone.now', return_value=NOW)
        clock.start()
        self.addCleanup(clock.stop)

    def installment(self, due_date, **fields):
        return Payment.objects.create(rental=self.rental, due_date=due_date, amount=500_000, **fields)

    def run_notices(self, today=TODAY):
        mail.outbox.clear()
        return send_notices(self.org, today)


@tag('integration', 'RF12')
class TenantReminderTests(NoticesCase):
    def test_up_to_three_days_before_and_only_once(self):
        inside = [self.installment(TODAY + timedelta(days=n)) for n in (0, 3)]
        self.installment(TODAY + timedelta(days=4))
        self.installment(TODAY + timedelta(days=1), payment_date=TODAY)
        self.assertEqual(self.run_notices(), {'reminders': 2, 'overdue': 0, 'failed': 0})
        self.assertEqual([m.to for m in mail.outbox], [[self.tenant.email]] * 2)
        self.assertEqual(set(Notice.objects.values_list('payment', flat=True)), {p.pk for p in inside})
        self.assertEqual(self.run_notices()['reminders'], 0)
        self.assertEqual(self.run_notices(TODAY + timedelta(days=1))['reminders'], 1)  # la que ya quedó a 3 días

    def test_what_it_says_and_who_it_comes_from(self):
        Rental.objects.filter(pk=self.rental.pk).update(late_fee_type='fixed', late_fee_value=20_000,
                                                        late_fee_grace_days=2)
        self.installment(date(2026, 12, 5))
        self.run_notices()
        message = mail.outbox[0]
        self.assertEqual(message.subject, 'Tu arriendo vence en 3 días: $500.000')
        self.assertIn('"Corredora avisos (Nua)" <avisos@nua.cl>', message.from_email)
        self.assertEqual(message.reply_to, ['hola@avisos.cl'])
        for text in ('Calle a 100 vence en 3 días, el 5 de diciembre', 'NUA-',
                     'una multa de $20.000 por cuota atrasada, con 2 días de gracia'):
            self.assertIn(text, message.body)

    def test_in_uf_it_says_the_amount_is_an_estimate(self):
        Rental.objects.filter(pk=self.rental.pk).update(is_uf=True, price_uf=Decimal('12.50'))
        self.installment(date(2026, 12, 4), amount_uf=Decimal('12.50'), uf_value=Decimal('40000'), uf_date=TODAY)
        self.run_notices()
        self.assertIn('Monto: 12,50 UF, $500.000 con la UF de hoy', mail.outbox[0].body)

    def test_voided_installments_and_opted_out_organizations_write_to_nobody(self):
        self.installment(date(2026, 12, 4))
        Rental.objects.filter(pk=self.rental.pk).update(active=False, ended_on=date(2026, 12, 1))
        self.assertEqual(self.run_notices(), {'reminders': 0, 'overdue': 0, 'failed': 0})
        Rental.objects.filter(pk=self.rental.pk).update(active=True, ended_on=None)
        self.org.remind_tenants = False
        self.run_notices()
        self.assertEqual(mail.outbox, [])
        # El corredor igual se entera dentro de Nua, y queda anotado que no se le escribió a nadie.
        self.assertEqual(Notification.objects.get(user=self.agent).type, 'payment_due')
        self.assertEqual(Notice.objects.get().recipient, '')

    def test_a_failed_email_is_tried_again_the_next_day(self):
        self.installment(date(2026, 12, 5))
        with mock.patch('django.core.mail.EmailMessage.send', side_effect=OSError('sin conexión')), \
                self.assertLogs('notices.services', level='ERROR'):
            self.assertEqual(self.run_notices()['failed'], 1)
        self.assertFalse(Notice.objects.exists() or Notification.objects.exists())
        self.assertEqual(self.run_notices(TODAY + timedelta(days=1))['reminders'], 1)

    def test_it_appears_in_the_history_of_the_contract(self):
        self.installment(date(2026, 12, 5))
        self.run_notices()
        client = APIClient()
        client.force_authenticate(self.titular)
        event = client.get(reverse('rental-history', args=[self.rental.public_id])).data[0]
        self.assertEqual((event['title'], event['detail']),
                         ('Se envió el recordatorio de la cuota del 5 de diciembre de 2026',
                          f'Por correo a {self.tenant.email}'))


@tag('integration', 'RF12')
class OverdueNoticeTests(NoticesCase):
    def test_one_email_to_the_broker_in_charge_with_everything_that_went_overdue(self):
        Rental.objects.filter(pk=self.rental.pk).update(late_fee_type='daily', late_fee_value=1)
        for due in (date(2026, 11, 1), date(2026, 12, 1)):
            self.installment(due)
        self.assertEqual(self.run_notices()['overdue'], 1)
        message = mail.outbox[0]
        self.assertEqual((message.to, message.subject), ([self.agent.email], '2 cuotas quedaron atrasadas'))
        self.assertIn('venció el 1 de noviembre · $500.000 más $155.000 de multa', message.body)
        self.assertIn('https://nua.cl/dashboard/pagos?mes=2026-12', message.body)
        self.assertEqual(Notification.objects.get(user=self.agent).type, 'payment_overdue')
        self.assertEqual(self.run_notices()['overdue'], 0)

    def test_without_a_broker_in_charge_it_goes_to_the_titular_and_the_email_can_be_turned_off(self):
        self.agent.is_active = False
        self.agent.save()
        self.installment(date(2026, 12, 1))
        self.org.notify_overdue = False
        self.assertEqual(self.run_notices()['overdue'], 0)
        self.assertEqual(Notification.objects.get().user, self.titular)
        self.installment(date(2026, 11, 1))
        self.org.notify_overdue = True
        self.run_notices()
        self.assertEqual(mail.outbox[0].to, [self.titular.email])

    def test_contracts_about_to_end_are_announced_once(self):
        Rental.objects.filter(pk=self.rental.pk).update(end_date=TODAY + timedelta(days=30))
        self.run_notices()
        self.run_notices()
        self.assertEqual(list(Notification.objects.values_list('type', flat=True)), ['rental_expiring'])

    def test_the_switches_are_edited_by_whoever_manages_the_organization(self):
        client = APIClient()
        client.force_authenticate(self.titular)
        data = client.patch('/api/organization/', {'remind_tenants': False, 'notify_overdue': False}, format='json').data
        self.assertEqual((data['remind_tenants'], data['notify_overdue']), (False, False))


@tag('integration', 'RF12')
class DailyTaskTests(NoticesCase):
    def setUp(self):
        super().setUp()
        # Cierra la conexión entre tareas: en una prueba es la de la transacción que se deshace.
        connections = mock.patch('core.management.commands.daily.close_old_connections')
        connections.start()
        self.addCleanup(connections.stop)

    def call(self, name='send_notices'):
        out = StringIO()
        call_command(name, stdout=out)
        return out.getvalue()

    def test_only_organizations_with_full_access(self):
        self.installment(TODAY)
        subscription = subscribe(self.org, make_plan(kind=self.org.kind), status='suspended')
        self.assertIn('0 recordatorio(s)', self.call())
        subscription.status = 'active'
        subscription.save()
        self.assertIn('1 recordatorio(s)', self.call())

    @override_settings(EMAIL_HOST='', DEBUG=False)
    def test_without_an_email_account_only_the_notices_inside_nua(self):
        self.installment(TODAY)
        self.assertIn('Sin cuenta de correo', self.call())
        self.assertEqual((mail.outbox, Notification.objects.count()), ([], 1))

    def test_a_failure_does_not_stop_the_other_tasks(self):
        self.installment(TODAY)
        with mock.patch('core.management.commands.sync_uf.get_uf_value', return_value=None), \
                self.assertLogs('core.management.commands.daily', level='ERROR'), \
                self.assertRaisesMessage(CommandError, 'sync_uf'):
            self.call('daily')
        self.assertEqual(len(mail.outbox), 1)

    def test_failed_emails_end_with_an_error(self):
        self.installment(TODAY)
        with mock.patch('django.core.mail.EmailMessage.send', side_effect=OSError), \
                self.assertLogs('notices.services', level='ERROR'), self.assertRaisesMessage(CommandError, '1 correo(s)'):
            self.call()

    def test_the_loop_waits_until_the_next_morning(self):
        class Stop(Exception):
            pass

        with mock.patch('core.management.commands.daily.call_command') as run, \
                mock.patch('core.management.commands.daily.time.sleep', side_effect=[None, Stop]) as sleep, \
                self.assertRaises(Stop):
            call_command('daily', '--loop')
        self.assertEqual(run.call_count, 6)  # al partir y una vez más
        self.assertEqual(sleep.call_args_list[0].args[0],
                         seconds_until_next_run(timezone.localtime(NOW), 8))


@tag('unit', 'RF12')
class NextRunTests(SimpleTestCase):
    def test_today_if_it_is_still_early_otherwise_tomorrow(self):
        chile = ZoneInfo('America/Santiago')
        cases = [((2026, 12, 2, 7, 30), 1800), ((2026, 12, 2, 8, 0), 86_400), ((2026, 12, 31, 20, 0), 12 * 3600),
                 ((2027, 4, 3, 20, 0), 13 * 3600)]  # esa noche termina el horario de verano: una hora más
        for now, seconds in cases:
            with self.subTest(now=now):
                self.assertEqual(seconds_until_next_run(datetime(*now, tzinfo=chile), 8), seconds)
