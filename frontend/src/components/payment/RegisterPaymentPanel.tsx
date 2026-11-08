import React, { useEffect, useState } from "react";
import { Alert, Button, Cifra, LeaderRow, Leaders, Money, Select, SidePanel, TextField, useToast } from "../ui";
import { useRegisterPayment } from "../../hooks/usePayments";
import { apiErrorMessage } from "../../utils/apiErrors";
import { dueLabel, formatDayMonth, formatMediumDate } from "../../utils/dates";
import { formatAddress, formatMoney } from "../../utils/formatters";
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
 * una vez registrado, el pago no se puede borrar.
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
      toast.show(`Pago registrado: ${payment.rental_detail.property.address} · ${formatMoney(payment.amount)}`);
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
            <Button type="submit" form="form-pago" loading={register.isPending}>
              Registrar {formatMoney(payment.amount)}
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
            <LeaderRow label="Monto" valueClassName="font-medium">
              <Money amount={payment.amount} />
            </LeaderRow>
          </Leaders>
          <form id="form-pago" className="mt-8 space-y-5" noValidate onSubmit={submit}>
            {error ? <Alert severity="error">{error}</Alert> : null}
            <div className="grid grid-cols-2 gap-4">
              <TextField
                label="Fecha de pago"
                type="date"
                className="cifra"
                value={date}
                max={today}
                onChange={(e) => setDate(e.target.value)}
              />
              <Select label="Método" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </div>
            <p className="text-xs leading-relaxed text-tinta-3">
              El monto no se edita: es el de la cuota. Después de registrarlo, el pago no se puede borrar.
            </p>
          </form>
        </>
      ) : null}
    </SidePanel>
  );
}
