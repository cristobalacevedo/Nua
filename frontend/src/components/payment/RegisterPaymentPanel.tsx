import React, { useEffect, useState } from "react";
import { Alert, Button, Cifra, LeaderRow, Leaders, DateField, Money, Select, SidePanel, useToast } from "../ui";
import { useRegisterPayment } from "../../hooks/usePayments";
import { useUfOn } from "../../hooks/useUfOn";
import { apiErrorMessage } from "../../utils/apiErrors";
import { dueLabel, formatDayMonth, formatMediumDate } from "../../utils/dates";
import { formatAddress, formatMoney } from "../../utils/formatters";
import { formatUfValue } from "../../utils/property";
import { amountOn, formatUfPrice, isEarlyUfPayment } from "../../utils/uf";
import type { Payment, PaymentMethod } from "../../types/api";

const METHODS: PaymentMethod[] = ["Transferencia", "Efectivo", "Cheque", "Otro"];

interface RegisterPaymentPanelProps {
  /** Cuota a registrar; con null el panel está cerrado. */
  payment: Payment | null;
  onClose: () => void;
  /** "Hoy" en la zona del usuario: fecha por defecto y máxima (el pago no puede ser futuro). */
  today: string;
}

/**
 * Registrar el pago de una cuota: fecha y método. El monto no se edita (es el de la cuota) y,
 * una vez registrado, el pago no se puede borrar. Una cuota en UF que se paga antes de vencer vale la UF
 * del día del pago: el monto sigue a la fecha elegida.
 */
export function RegisterPaymentPanel({ payment, onClose, today }: RegisterPaymentPanelProps) {
  const register = useRegisterPayment();
  const toast = useToast();
  const [date, setDate] = useState(today);
  const [method, setMethod] = useState<PaymentMethod>("Transferencia");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (payment) {
      setDate(today);
      setMethod(payment.rental_detail.payment_method);
      setError(null);
    }
  }, [payment, today]);

  const early = payment != null && Boolean(date) && date <= today && isEarlyUfPayment(payment, date);
  const ufOfDay = useUfOn(early ? date : null);
  const amount = payment ? amountOn(payment, early ? date : payment.due_date, ufOfDay.data?.value) : null;
  const ufUsed = early ? { value: ufOfDay.data?.value, day: date } : { value: payment?.uf_value, day: payment?.uf_date };

  const place = payment ? formatAddress(payment.rental_detail.property) : "";

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!payment) return;
    if (!date) {
      setError("Falta la fecha de pago.");
      return;
    }
    if (date > today) {
      setError("La fecha de pago no puede ser futura.");
      return;
    }
    try {
      await register.mutateAsync({ id: payment.id, payment_date: date, payment_method: method });
      toast.show(`Pago registrado: ${payment.rental_detail.property.address} · ${formatMoney(amount ?? payment.amount)}`);
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, "No se pudo registrar el pago. Intenta de nuevo."));
    }
  };

  return (
    <SidePanel
      open={payment != null}
      onClose={onClose}
      disableDismiss={register.isPending}
      label="Registrar pago"
      title={place}
      subtitle={payment ? `${payment.rental_detail.property.town} · ${payment.rental_detail.tenant.full_name}` : null}
      footer={
        payment ? (
          <>
            <Button type="submit" form="form-pago" loading={register.isPending} disabled={amount == null}>
              Registrar{amount == null ? "" : ` ${formatMoney(amount)}`}
            </Button>
            <Button variant="outline" color="neutral" onClick={onClose} disabled={register.isPending}>
              Cancelar
            </Button>
          </>
        ) : null
      }
    >
      {payment ? (
        <>
          {payment.due_date < today ? (
            <Alert severity="warning" className="mt-6">
              Esta cuota venció el {formatDayMonth(payment.due_date)} y lleva {dueLabel(payment.due_date, today)}.
            </Alert>
          ) : null}
          <Leaders className="mt-8">
            {payment.number ? (
              <LeaderRow label="Cuota">
                <Cifra>{payment.number}</Cifra> de <Cifra>{payment.rental_detail.duration_months}</Cifra>
              </LeaderRow>
            ) : null}
            <LeaderRow label="Vencimiento" mono>
              {formatMediumDate(payment.due_date)}
            </LeaderRow>
            {payment.amount_uf != null ? (
              <>
                <LeaderRow label="Canon" mono>
                  {formatUfValue(payment.amount_uf)}
                </LeaderRow>
                {ufUsed.value && ufUsed.day ? (
                  <LeaderRow label={`UF del ${formatMediumDate(ufUsed.day)}`} mono>
                    {formatUfPrice(ufUsed.value)}
                  </LeaderRow>
                ) : null}
              </>
            ) : null}
            <LeaderRow label="Monto" valueClassName="font-medium">
              {amount == null ? "—" : <Money amount={amount} />}
            </LeaderRow>
          </Leaders>
          {early && amount == null && !ufOfDay.isFetching ? (
            <Alert severity="error" className="mt-6">
              No pudimos obtener la UF de ese día para calcular el monto. Intenta de nuevo en unos minutos.
            </Alert>
          ) : null}
          <form id="form-pago" className="mt-8 space-y-5" noValidate onSubmit={submit}>
            {error ? <Alert severity="error">{error}</Alert> : null}
            <div className="grid grid-cols-2 gap-4">
              <DateField label="Fecha de pago" value={date} max={today} today={today} onChange={setDate} />
              <Select label="Método" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </div>
            <p className="text-xs leading-relaxed text-tinta-3">
              {payment.amount_uf != null
                ? "El monto no se edita: usa la UF del vencimiento o, si se paga antes, la del día del pago."
                : "El monto no se edita: es el de la cuota."}{" "}
              Después de registrarlo, el pago no se puede borrar.
            </p>
          </form>
        </>
      ) : null}
    </SidePanel>
  );
}
