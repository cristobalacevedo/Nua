"""
Reglas de coincidencia de la conciliación (RF07). Python puro: reciben movimientos y cuotas ya leídos.

Las cuotas candidatas son las impagas y vigentes (`Payment.objects.in_force()`) de la corredora. Nada se
registra solo: cada regla produce *sugerencias* que el corredor confirma con un clic (decisión del
2026-12-10).

1. Código de pago: si la glosa o la referencia traen el código de un contrato (`codes.py`), el contrato
   queda identificado.
2. RUT: si no, el RUT del movimiento (columna o glosa) identifica los contratos de ese arrendatario.
3. Con contratos identificados, por cada uno se sugiere la cuota impaga más antigua por el monto exacto
   y, si el abono paga varias cuotas seguidas, las más antiguas cuya suma es exacta. Se consideran cuotas
   que vencen hasta PREPAYMENT_DAYS después del abono (un pago adelantado). Sin monto exacto: sin
   coincidencia.
4. Heurística: si el movimiento no identifica contratos, se sugieren las cuotas por el monto exacto que
   vencen dentro de ±BUSINESS_DAYS días hábiles (lunes a viernes) de la fecha del abono.

Los movimientos se recorren por fecha. Una cuota que es la única sugerencia de un movimiento
identificado (por código o RUT) queda reservada para él: no se le ofrece a los siguientes. Así, dos
transferencias del mismo arrendatario sugieren dos cuotas distintas.

El monto esperado de cada cuota es su monto en pesos. En un contrato en UF, una cuota pagada antes de vencer
vale la UF del día del abono (properties/uf_canon.py): `Installment.early_amounts` trae ese monto por día.

Una cuota atrasada con multa pactada (RF08, properties/late_fees.py) se puede pagar con o sin ella: el abono
calza si es por el arriendo o por el arriendo más la multa a su fecha (`Installment.fees`, por día). La
sugerencia dice cuál de las dos es (`Option.with_fees`).
"""
from dataclasses import dataclass, field
from datetime import date, timedelta

from .codes import find_codes

BUSINESS_DAYS = 3
PREPAYMENT_DAYS = 31

CODE, RUT, AMOUNT, MANUAL = 'code', 'rut', 'amount', 'manual'
IDENTIFYING_RULES = (CODE, RUT)


@dataclass(frozen=True)
class Movement:
    key: object
    date: date
    amount: int
    text: str = ''      # glosa y referencia, donde se busca el código
    rut: str = ''


@dataclass(frozen=True)
class Installment:
    key: object
    rental: object
    due_date: date
    amount: int          # monto esperado en pesos
    tenant_rut: str = ''
    code: str = ''       # clave del código de pago de su contrato (codes.code_key)
    early_amounts: dict = field(default_factory=dict, compare=False)  # {día del abono: monto}, en UF
    fees: dict = field(default_factory=dict, compare=False)  # {día del abono: multa por atraso}

    def amount_on(self, day, with_fees=False):
        return self.early_amounts.get(day, self.amount) + (self.fees.get(day, 0) if with_fees else 0)


@dataclass(frozen=True)
class Option:
    installments: tuple  # claves de las cuotas, de la más antigua a la más nueva
    rule: str
    total: int
    with_fees: bool = False  # el abono incluye la multa por atraso

    @property
    def identifying(self):
        return self.rule in IDENTIFYING_RULES


def add_business_days(day: date, days: int) -> date:
    """`day` más (o menos) `days` días hábiles, contando de lunes a viernes."""
    step = 1 if days >= 0 else -1
    remaining = abs(days)
    while remaining:
        day += timedelta(days=step)
        if day.weekday() < 5:
            remaining -= 1
    return day


def business_window(day: date, days: int = BUSINESS_DAYS):
    return add_business_days(day, -days), add_business_days(day, days)


def identify(movement: Movement, by_code: dict, by_rut: dict):
    """(regla, contratos) que el movimiento identifica, o (None, []) si ninguno."""
    rentals = sorted({rental for code in find_codes(movement.text) for rental in by_code.get(code, ())}, key=str)
    if rentals:
        return CODE, rentals
    if movement.rut and movement.rut in by_rut:
        return RUT, sorted(by_rut[movement.rut], key=str)
    return None, []


def rental_options(movement: Movement, pending: list, rule: str) -> list:
    """Las sugerencias dentro de un contrato: la cuota más antigua por el monto exacto y, si el abono cubre
    varias, las más antiguas seguidas cuya suma es exacta. `pending` va ordenado por vencimiento."""
    limit = movement.date + timedelta(days=PREPAYMENT_DAYS)
    pending = [i for i in pending if i.due_date <= limit]
    options = []
    for with_fees in fee_modes(movement, pending):
        single = next((i for i in pending if matches_amount(i, movement, with_fees)), None)
        if single is not None:
            options.append(Option((single.key,), rule, movement.amount, with_fees))
        total = 0
        for count, installment in enumerate(pending, start=1):
            total += installment.amount_on(movement.date, with_fees)
            if total > movement.amount:
                break
            if count >= 2 and total == movement.amount:
                options.append(Option(tuple(i.key for i in pending[:count]), rule, total, with_fees))
                break
    return options


def fee_modes(movement: Movement, pending: list):
    """Solo el arriendo y, si alguna cuota tiene multa ese día, también el arriendo con multa."""
    return (False, True) if any(i.fees.get(movement.date) for i in pending) else (False,)


def matches_amount(installment: Installment, movement: Movement, with_fees: bool) -> bool:
    if with_fees and not installment.fees.get(movement.date):
        return False  # sin multa es la misma opción que la de solo el arriendo
    return installment.amount_on(movement.date, with_fees) == movement.amount


def amount_options(movement: Movement, pending: list) -> list:
    start, end = business_window(movement.date)
    return [Option((i.key,), AMOUNT, movement.amount, with_fees)
            for with_fees in fee_modes(movement, pending) for i in pending
            if matches_amount(i, movement, with_fees) and start <= i.due_date <= end]


@dataclass(frozen=True)
class Contract:
    """Un contrato de la corredora, tenga o no cuotas pendientes: el código o el RUT lo identifican igual."""
    key: object
    code: str = ''
    tenant_rut: str = ''


def match_all(movements: list, installments: list, contracts: list | None = None) -> dict:
    """{clave del movimiento: [Option, …]} para cada movimiento (lista vacía: sin coincidencia).

    `contracts` son todos los contratos de la corredora; sin ellos se deducen de las cuotas. Un movimiento
    que identifica un contrato sin cuotas pendientes por ese monto queda sin coincidencia (no pasa a la
    heurística: ya se sabe de quién es)."""
    ordered = sorted(installments, key=lambda i: (i.due_date, str(i.key)))
    if contracts is None:
        contracts = [Contract(i.rental, i.code, i.tenant_rut) for i in ordered]
    by_code, by_rut, by_rental = {}, {}, {}
    for contract in contracts:
        if contract.code:
            by_code.setdefault(contract.code, set()).add(contract.key)
        if contract.tenant_rut:
            by_rut.setdefault(contract.tenant_rut, set()).add(contract.key)
    for installment in ordered:
        by_rental.setdefault(installment.rental, []).append(installment)

    reserved = set()
    result = {}
    for movement in sorted(movements, key=lambda m: (m.date, str(m.key))):
        rule, rentals = identify(movement, by_code, by_rut)
        if rule:
            options = []
            for rental in rentals:
                pending = [i for i in by_rental.get(rental, []) if i.key not in reserved]
                options += rental_options(movement, pending, rule)
        else:
            options = amount_options(movement, [i for i in ordered if i.key not in reserved])
        if len(options) == 1 and options[0].identifying:
            reserved.update(options[0].installments)
        result[movement.key] = options
    return result
