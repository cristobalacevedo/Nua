"""
Calendario de cuotas de un contrato: una por mes desde el inicio, con relativedelta (el 31 de enero
pasa al 28 o 29 de febrero y vuelve al 31 en marzo), y la primera prorrateada si corresponde.

Es la misma regla que la vista previa del frontend (`previewInstallments` en NewRentalPanel.tsx); las
dos se prueban con la tabla compartida `backend/testdata/cuotas.json`.
"""
from datetime import date

from dateutil.relativedelta import relativedelta


def build_installments(start_date: date, duration_months: int, price_clp: int,
                       is_prorated: bool = False, prorated_amount: int | None = None) -> list[tuple[date, int]]:
    """[(vencimiento, monto), …], una por mes de duración."""
    installments = []
    for i in range(duration_months):
        amount = prorated_amount if i == 0 and is_prorated and prorated_amount else price_clp
        installments.append((start_date + relativedelta(months=i), amount))
    return installments
