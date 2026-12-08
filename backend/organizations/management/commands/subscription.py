"""
Ciclo de la suscripción de una corredora desde la terminal, mientras no exista la consola (fases 4 a 6):

    manage.py subscription <id o RUT> show
    manage.py subscription <id o RUT> suspend --reason "Pago pendiente de octubre"
    manage.py subscription <id o RUT> reactivate
    manage.py subscription <id o RUT> mark-past-due
    manage.py subscription <id o RUT> mark-paid [--next-billing AAAA-MM-DD]
    manage.py subscription <id o RUT> extend-trial --until AAAA-MM-DD
    manage.py subscription <id o RUT> change-plan --plan corredora-pro
    manage.py subscription <id o RUT> cancel --reason "La corredora cerró"

Usa las mismas transiciones que la consola (organizations/subscriptions.py).
"""
from datetime import date

from django.core.management.base import BaseCommand, CommandError

from core.utils import format_rut
from organizations import subscriptions
from organizations.models import Organization, Plan
from organizations.subscriptions import InvalidTransition, effective_status

ACTIONS = ('show', 'suspend', 'reactivate', 'mark-past-due', 'mark-paid', 'extend-trial', 'change-plan', 'cancel')


def _limit(value):
    """Un límite nulo es sin límite; uno de 0 es 0 (no se puede crear ninguno)."""
    return 'sin límite' if value is None else value


def _date(value, name):
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        raise CommandError(f"--{name} debe ser una fecha AAAA-MM-DD.")


class Command(BaseCommand):
    help = "Muestra o cambia la suscripción de una corredora (suspender, reactivar, cambiar de plan…)."

    def add_arguments(self, parser):
        parser.add_argument('organization', help="Id o RUT de la corredora.")
        parser.add_argument('action', choices=ACTIONS)
        parser.add_argument('--reason', default='')
        parser.add_argument('--until', help="Nuevo término de la prueba (extend-trial).")
        parser.add_argument('--plan', help="Código del plan (change-plan).")
        parser.add_argument('--next-billing', dest='next_billing', help="Próximo cobro (mark-paid).")

    def handle(self, *args, organization, action, **options):
        org = self._organization(organization)
        if org.subscription_or_none is None and action != 'show':
            raise CommandError(f"{org.display_name} no tiene suscripción.")
        reason = options['reason']
        try:
            if action == 'suspend':
                subscriptions.suspend(org, reason)
            elif action == 'reactivate':
                subscriptions.reactivate(org, reason)
            elif action == 'mark-past-due':
                subscriptions.mark_past_due(org, reason)
            elif action == 'mark-paid':
                next_billing = _date(options['next_billing'], 'next-billing') if options['next_billing'] else None
                subscriptions.mark_paid(org, reason, next_billing_date=next_billing)
            elif action == 'extend-trial':
                subscriptions.extend_trial(org, _date(options['until'], 'until'), reason)
            elif action == 'change-plan':
                plan = Plan.objects.filter(code=options['plan']).first()
                if plan is None:
                    raise CommandError(f"No existe el plan «{options['plan']}».")
                subscriptions.change_plan(org, plan, reason)
            elif action == 'cancel':
                subscriptions.cancel(org, reason)
        except (InvalidTransition, ValueError) as exc:
            raise CommandError(str(exc))
        self._show(org)

    def _organization(self, value):
        queryset = Organization.objects.select_related('subscription__plan')
        org = queryset.filter(pk=int(value)).first() if value.isdigit() else None
        org = org or queryset.filter(rut=format_rut(value)).first()
        if org is None:
            raise CommandError(f"No existe la corredora «{value}».")
        return org

    def _show(self, org):
        subscription = org.subscription_or_none
        if subscription is None:
            self.stdout.write(f"{org.display_name}: sin suscripción (acceso completo, sin límites).")
            return
        self.stdout.write(
            f"{org.display_name} ({org.rut}) · plan {subscription.plan.name} · {effective_status(org)}"
            + (f" · prueba hasta {subscription.trial_ends_at}" if subscription.trial_ends_at else "")
            + (f" · motivo: {subscription.status_reason}" if subscription.status_reason else "")
        )
        self.stdout.write(
            f"Límites: {_limit(org.property_limit)} propiedades, {_limit(org.user_limit)} usuarios, "
            f"{_limit(org.storage_limit_mb)} MB."
        )
