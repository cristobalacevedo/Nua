"""
Operaciones de la conciliación (RF07): importar una cartola, calcular las sugerencias de los abonos por
conciliar y confirmar, asignar, descartar o deshacer.

- Las sugerencias no se guardan: se calculan al consultar (OpenMatches) contra las cuotas pendientes de
  ese momento, así nunca apuntan a una cuota que ya se pagó, se anuló o quedó sin efecto.
- Confirmar registra el pago de cada cuota como lo haría el corredor a mano (fecha del abono, método
  Transferencia): queda en el historial y no se puede borrar. Deshacer anula ese registro.
- Anular a mano el registro de una cuota conciliada (PATCH payment_date: null) devuelve su abono a
  "por conciliar" (signals.py).
"""
import hashlib
import os
from collections import Counter, defaultdict
from contextvars import ContextVar

from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from simple_history.utils import bulk_create_with_history

from core.uf_utils import get_uf_values
from documents.services import issue_receipt, settled_message, settlement_of, void_receipt
from organizations.plans import check_storage_quota
from properties.late_fees import fee_on, settle_late_fee
from properties.models import Payment, Rental
from properties.uf_canon import UF_FIELDS, UFUnavailable, reprice, to_clp

from . import matching
from .codes import code_key, find_codes
from .models import BankMovement, BankStatement, MatchRule, MovementStatus, ReconciledPayment
from .parsing import MAX_REPORTED_ERRORS, StatementError, normalize_header, parse_statement

TRANSFER = 'Transferencia'
FEE_FIELDS = ('late_fee', 'late_fee_waived')
SUGGESTED, UNMATCHED = 'suggested', 'unmatched'

# Mientras la conciliación misma anula registros (deshacer), la señal de signals.py no interviene.
releasing = ContextVar('reconciliation_releasing', default=False)


class ReconciliationError(Exception):
    """Una operación que no se puede hacer; `conflict` es un 409 (el estado cambió), si no, un 400."""

    def __init__(self, message, conflict=False):
        super().__init__(message)
        self.message = message
        self.conflict = conflict


def clp(amount):
    """$1.234.567"""
    return '$' + f'{amount:,}'.replace(',', '.')


def expected_amount(payment, day, uf_by_day):
    """Pesos que se esperan por una cuota en un abono del día `day`: su monto o, si es de un contrato en UF y se
    paga antes de vencer, su valor a la UF de ese día (properties/uf_canon.py)."""
    if payment.amount_uf is None or day >= payment.due_date or day not in uf_by_day:
        return payment.amount
    return to_clp(payment.amount_uf, uf_by_day[day])


# ── Importar ──

def fingerprint(movement, occurrence):
    key = '|'.join([movement.date.isoformat(), str(movement.amount), movement.rut,
                    normalize_header(movement.reference), normalize_header(movement.description), str(occurrence)])
    return hashlib.sha256(key.encode()).hexdigest()


def _extension(name):
    return os.path.splitext(name or '')[1].lower()


# Lo que dicen las glosas de cualquier transferencia: no identifica a nadie.
GENERIC_WORDS = {'transferencia', 'transf', 'traspaso', 'tef', 'abono', 'pago', 'arriendo', 'deposito', 'recibida', 'recibido',
                 'electronica', 'internet', 'central', 'cuenta', 'corriente', 'banco', 'desde', 'para', 'otro', 'otros', 'bancos',
                 'por', 'del', 'los', 'las', 'nua', 'rut'}


def _same_credit(one, other):
    """¿Son el mismo abono, con la misma fecha y monto, en dos cartolas de distinto formato? Lo dicen el RUT, el código
    de pago, el número de operación o dos palabras del nombre. Sin nada en común pueden ser dos cuentas distintas."""
    if one.rut and other.rut:
        return one.rut == other.rut
    codes = find_codes(f'{one.description} {one.reference}'), find_codes(f'{other.description} {other.reference}')
    if all(codes):
        return codes[0] == codes[1]
    references = [normalize_header(m.reference).lstrip('0') for m in (one, other)]
    if references[0] and references[0] == references[1]:
        return True
    names = [{w for w in normalize_header(m.description).split() if len(w) > 2 and w.isalpha()} for m in (one, other)]
    return len((names[0] & names[1]) - GENERIC_WORDS) >= 2


def imported_in_another_format(organization, movements, extension):
    """Los abonos que ya venían en una cartola de otro formato: el PDF y la planilla del mismo mes traen glosas
    distintas, así que la huella no basta (`_same_credit`). Cada abono guardado cuenta una vez."""
    if not movements:
        return []
    saved = defaultdict(list)
    dates = [m.date for m in movements]
    for movement in (BankMovement.objects.filter(organization=organization, date__range=(min(dates), max(dates)))
                     .select_related('statement').order_by('id')):
        if _extension(movement.statement.file.name) != extension:
            saved[movement.date, movement.amount].append(movement)
    repeated = []
    for movement in movements:
        candidates = saved[movement.date, movement.amount]
        same = next((c for c in candidates if _same_credit(c, movement)), None)
        if same is not None:
            candidates.remove(same)
            repeated.append(movement)
    return repeated


def import_statement(organization, user, upload, today):
    """Lee la cartola y guarda sus abonos nuevos. StatementError si no se puede; PlanLimitExceeded sin espacio."""
    data = upload.read()
    upload.seek(0)
    parsed = parse_statement(upload.name, data, today)

    seen = Counter()
    prints = []
    for movement in parsed.movements:
        base = (movement.date, movement.amount, movement.rut, movement.reference, movement.description)
        seen[base] += 1
        prints.append(fingerprint(movement, seen[base]))
    existing = set(BankMovement.objects.filter(organization=organization, fingerprint__in=prints)
                   .values_list('fingerprint', flat=True))
    new = [(m, fp) for m, fp in zip(parsed.movements, prints) if fp not in existing]
    repeated = {id(m) for m in imported_in_another_format(organization, [m for m, _ in new], _extension(upload.name))}
    new = [(m, fp) for m, fp in new if id(m) not in repeated]
    if not new:
        raise StatementError(f'Los {len(prints)} abonos de esta cartola ya se habían importado.'
                             if len(prints) > 1 else 'El abono de esta cartola ya se había importado.')
    check_storage_quota(organization, upload.size)

    statement = BankStatement.objects.create(
        organization=organization, file=upload, original_name=(upload.name or 'cartola')[:255],
        first_date=min(m.date for m, _ in new), last_date=max(m.date for m, _ in new),
        movements_count=len(new), debits_skipped=parsed.debits, duplicates_skipped=len(prints) - len(new),
        row_errors=[{'row': row, 'message': message} for row, message in parsed.errors[:MAX_REPORTED_ERRORS]],
        row_errors_count=len(parsed.errors), created_by=user,
    )
    # Crear en bloque no pasa por save(): la corredora va explícita.
    bulk_create_with_history([
        BankMovement(organization_id=organization.pk, statement=statement, row=m.row, date=m.date, amount=m.amount,
                     description=m.description, rut=m.rut, reference=m.reference, fingerprint=fp)
        for m, fp in new
    ], BankMovement)
    return statement


# ── Sugerencias ──

class OpenMatches:
    """Las sugerencias de todos los abonos por conciliar de una corredora, con las cuotas pendientes de ahora."""

    def __init__(self, organization_id):
        self.organization_id = organization_id
        self.movements = {m.pk: m for m in BankMovement.objects.filter(
            organization_id=organization_id, status=MovementStatus.OPEN)}
        pending = (Payment.objects.in_force()
                   .filter(organization_id=organization_id, payment_date__isnull=True)
                   .select_related('rental__tenant', 'rental__property__town').order_by('due_date', 'id'))
        self.payments = {p.pk: p for p in pending}
        contracts = [matching.Contract(r.pk, code_key(r), r.tenant.rut)
                     for r in Rental.objects.filter(organization_id=organization_id).select_related('tenant')
                     .only('id', 'public_id', 'tenant__rut')]
        # La UF de cada abono solo hace falta si alguna cuota en UF podría estarse pagando antes de vencer.
        days = {m.date for m in self.movements.values()}
        early = [p for p in self.payments.values() if p.amount_uf is not None and days and p.due_date > min(days)]
        self.uf_by_day = get_uf_values(days) if early else {}
        early_keys = {p.pk for p in early}
        installments = [matching.Installment(
            p.pk, p.rental_id, p.due_date, p.amount, p.rental.tenant.rut, code_key(p.rental),
            {day: self.expected(p, day) for day in days} if p.pk in early_keys else {},
            {day: self.fee(p, day) for day in days} if p.rental.late_fee_type else {})
            for p in self.payments.values()]
        movements = [matching.Movement(m.pk, m.date, m.amount, f'{m.description} {m.reference}', m.rut)
                     for m in self.movements.values()]
        self.options = matching.match_all(movements, installments, contracts)

    def expected(self, payment, day):
        return expected_amount(payment, day, self.uf_by_day)

    @staticmethod
    def fee(payment, day):
        """La multa por atraso de la cuota si se paga ese día (0 si no hay cláusula o no está atrasada)."""
        return fee_on(payment, day)

    def options_for(self, movement):
        return self.options.get(movement.pk, [])

    def status_of(self, movement):
        if movement.status != MovementStatus.OPEN:
            return movement.status
        return SUGGESTED if self.options_for(movement) else UNMATCHED

    def is_exact(self, movement):
        """Una sola sugerencia y por código o RUT: la que "Confirmar las exactas" confirma de una vez."""
        options = self.options_for(movement)
        return movement.status == MovementStatus.OPEN and len(options) == 1 and options[0].identifying

    def counts(self, statement_id):
        result = {SUGGESTED: 0, UNMATCHED: 0, 'exact': 0}
        for movement in self.movements.values():
            if movement.statement_id == statement_id:
                result[self.status_of(movement)] += 1
                result['exact'] += self.is_exact(movement)
        return result


def closed_counts(statement_ids):
    """{cartola: {'reconciled': n, 'discarded': n}} en una consulta."""
    rows = (BankMovement.objects.filter(statement_id__in=statement_ids).values('statement_id')
            .annotate(reconciled=Count('id', filter=Q(status=MovementStatus.RECONCILED)),
                      discarded=Count('id', filter=Q(status=MovementStatus.DISCARDED))))
    return {r['statement_id']: {'reconciled': r['reconciled'], 'discarded': r['discarded']} for r in rows}


# ── Confirmar, asignar, descartar, deshacer ──

def _locked(movement, expected_status):
    movement = BankMovement.objects.select_for_update().get(pk=movement.pk)
    if movement.status != expected_status:
        messages = {
            MovementStatus.RECONCILED: 'Este abono ya está conciliado.',
            MovementStatus.DISCARDED: 'Este abono está descartado.',
            MovementStatus.OPEN: 'Este abono no está conciliado.',
        }
        raise ReconciliationError(messages[movement.status], conflict=True)
    return movement


def _chosen_installments(movement, matches, payment_ids):
    """(claves de las cuotas, regla, si incluye las multas) de lo que el corredor confirma o asigna."""
    options = matches.options_for(movement)
    if payment_ids is None:
        if len(options) == 1:
            return list(options[0].installments), options[0].rule, options[0].with_fees
        if options:
            raise ReconciliationError(f'Este abono tiene {len(options)} sugerencias: elige cuál confirmar.')
        raise ReconciliationError('Este abono no tiene sugerencias: asígnalo a una cuota.')

    chosen = [matches.payments.get(pk) for pk in payment_ids]
    if not chosen or any(p is None for p in chosen):
        raise ReconciliationError('Elige cuotas pendientes y vigentes de la corredora.')
    if len({p.rental_id for p in chosen}) != 1:
        raise ReconciliationError('Las cuotas que paga un mismo abono deben ser de un mismo contrato.')
    total = sum(matches.expected(p, movement.date) for p in chosen)
    fees = sum(matches.fee(p, movement.date) for p in chosen)
    if movement.amount not in (total, total + fees):
        with_fees = f' ({clp(total + fees)} con la multa por atraso)' if fees else ''
        raise ReconciliationError(f'El abono es de {clp(movement.amount)} y las cuotas elegidas suman {clp(total)}'
                                  f'{with_fees}: deben coincidir.')
    keys = tuple(p.pk for p in sorted(chosen, key=lambda p: (p.due_date, p.pk)))
    rule = next((o.rule for o in options if tuple(o.installments) == keys), MatchRule.MANUAL)
    return list(keys), rule, movement.amount != total


def _reprice(payment):
    try:
        reprice(payment, timezone.localdate())
    except UFUnavailable as exc:
        raise ReconciliationError(exc.message)


def confirm(movement, user, payment_ids=None, matches=None):
    """Registra el pago de las cuotas: la única sugerencia o las que el corredor eligió (`payment_ids`, claves
    internas de cuotas pendientes)."""
    with transaction.atomic():
        movement = _locked(movement, MovementStatus.OPEN)
        matches = matches or OpenMatches(movement.organization_id)
        keys, rule, with_fees = _chosen_installments(movement, matches, payment_ids)
        if movement.date > timezone.localdate():
            raise ReconciliationError('La fecha del abono es futura: no se puede registrar el pago.')
        payments = list(Payment.objects.select_for_update(of=('self',)).filter(pk__in=keys, payment_date__isnull=True)
                        .select_related('rental').order_by('due_date', 'id'))
        if len(payments) != len(keys):
            raise ReconciliationError('Una de las cuotas ya se registró mientras tanto: revisa las sugerencias.',
                                      conflict=True)
        for payment in payments:
            payment.payment_date = movement.date
            payment.payment_method = TRANSFER
            _reprice(payment)
            # Si el abono no la incluye, la multa queda registrada como no cobrada.
            settle_late_fee(payment, charge=with_fees)
            payment.save(update_fields=['payment_date', 'payment_method', *UF_FIELDS, *FEE_FIELDS, 'updated_at'])
            ReconciledPayment.objects.create(movement=movement, payment=payment)
            issue_receipt(payment, user)
        # En UF, una cuota que seguía estimada se fija recién al pagarla: si ya no suma el abono, no se registra.
        if sum(p.amount + p.late_fee for p in payments) != movement.amount:
            raise ReconciliationError('El monto de la cuota cambió con la UF: revisa las sugerencias.', conflict=True)
        movement.status = MovementStatus.RECONCILED
        movement.rule = rule
        movement.reconciled_by = user
        movement.reconciled_at = timezone.now()
        movement.save(update_fields=['status', 'rule', 'reconciled_by', 'reconciled_at', 'updated_at'])
    return movement


def confirm_exact(statement, user):
    """Confirma de una vez los abonos de la cartola con una sola sugerencia por código o RUT."""
    with transaction.atomic():
        matches = OpenMatches(statement.organization_id)
        exact = [m for m in matches.movements.values() if m.statement_id == statement.pk and matches.is_exact(m)]
        for movement in sorted(exact, key=lambda m: (m.date, m.row)):
            confirm(movement, user, matches=matches)
    return len(exact)


def reopen(movement):
    movement.status = MovementStatus.OPEN
    movement.rule = ''
    movement.reconciled_by = None
    movement.reconciled_at = None
    movement.save(update_fields=['status', 'rule', 'reconciled_by', 'reconciled_at', 'updated_at'])


def discard(movement):
    with transaction.atomic():
        movement = _locked(movement, MovementStatus.OPEN)
        movement.status = MovementStatus.DISCARDED
        movement.save(update_fields=['status', 'updated_at'])
    return movement


def restore(movement):
    with transaction.atomic():
        reopen(_locked(movement, MovementStatus.DISCARDED))
    return movement


def undo(movement, user=None):
    """Anula el registro de las cuotas que pagó el abono (como PATCH payment_date: null) y lo deja por conciliar."""
    with transaction.atomic():
        movement = _locked(movement, MovementStatus.RECONCILED)
        token = releasing.set(True)
        try:
            for link in movement.links.select_related('payment__rental').order_by('payment__due_date'):
                settlement = settlement_of(link.payment)
                if settlement is not None:
                    raise ReconciliationError(settled_message('Esta cuota', settlement))
                link.payment.payment_date = None
                _reprice(link.payment)
                settle_late_fee(link.payment)
                link.payment.save(update_fields=['payment_date', *UF_FIELDS, *FEE_FIELDS, 'updated_at'])
                void_receipt(link.payment, user, 'Se deshizo la conciliación del pago.')
        finally:
            releasing.reset(token)
        movement.links.all().delete()
        reopen(movement)
    return movement


def release_payment(payment):
    """La cuota se anuló a mano: su abono vuelve a "por conciliar" (las otras cuotas que pagó siguen pagadas)."""
    for link in ReconciledPayment.objects.filter(payment=payment).select_related('movement'):
        movement = link.movement
        movement.links.all().delete()
        reopen(movement)
