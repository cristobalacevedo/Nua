"""
Multa por atraso según la cláusula del contrato (RF08).

La cláusula se pacta al crear el contrato y no cambia después (como el canon): un porcentaje del canon por cada
día de atraso o un monto fijo por cuota, después de los días de gracia. La multa de una cuota nunca pasa del
monto de la cuota: el artículo 1544 del Código Civil permite rebajar la pena que exceda el doble de la obligación
principal, contada esta en el doble.

Es la misma regla que `lateFee` del frontend (src/utils/lateFees.ts); las dos se prueban con la tabla
compartida `backend/testdata/multas.json`.

La multa se fija al registrar el pago, con su fecha: queda en `Payment.late_fee` o, si el corredor decide no
cobrarla, en `Payment.late_fee_waived`. Anular el registro las borra. Mientras la cuota no se paga, la multa
se calcula al consultar (`accrued`), no se guarda.
"""
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

DAILY, FIXED = 'daily', 'fixed'
MAX_DAILY_PERCENT = Decimal('5')
MAX_GRACE_DAYS = 30


def late_fee(kind: str, value, grace_days: int, due_date: date, paid_on: date, amount: int) -> int:
    """Pesos de multa de una cuota de `amount` que vence en `due_date` y se paga en `paid_on`."""
    days = (paid_on - due_date).days - grace_days
    if not kind or days <= 0:
        return 0
    fee = Decimal(amount) * Decimal(value) / 100 * days if kind == DAILY else Decimal(value)
    return min(int(fee.quantize(Decimal(1), rounding=ROUND_HALF_UP)), amount)


def fee_on(payment, day: date) -> int:
    """La multa de una cuota si se paga `day`, según su contrato."""
    rental = payment.rental
    return late_fee(rental.late_fee_type, rental.late_fee_value or 0, rental.late_fee_grace_days, payment.due_date,
                    day, payment.amount)


def accrued(payment, today: date) -> int:
    """La multa que lleva una cuota sin pagar; 0 si está pagada o sin efecto."""
    return 0 if payment.payment_date or payment.voided else fee_on(payment, today)


def settle_late_fee(payment, charge=True):
    """Fija la multa de la cuota según su pago, cobrada o condonada (no guarda). Va después de `reprice`."""
    fee = fee_on(payment, payment.payment_date) if payment.payment_date else 0
    payment.late_fee, payment.late_fee_waived = (fee, 0) if charge else (0, fee)


def clause_text(rental) -> str:
    """La cláusula en palabras, para los comprobantes: "0,5 % por día de atraso, con 3 días de gracia"."""
    if not rental.late_fee_type:
        return ''
    if rental.late_fee_type == DAILY:
        value = f'{rental.late_fee_value.normalize():f}'.replace('.', ',')
        text = f'{value} % del arriendo por día de atraso'
    else:
        text = f"${int(rental.late_fee_value):,} por cuota atrasada".replace(',', '.')
    grace = rental.late_fee_grace_days
    return f"{text}, con {grace} {'día' if grace == 1 else 'días'} de gracia" if grace else text
