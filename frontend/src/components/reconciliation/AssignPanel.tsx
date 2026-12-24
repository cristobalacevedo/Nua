import React, { useEffect, useState } from "react";
import { Alert, Autocomplete, Button, Checkbox, LeaderRow, Leaders, Money, SidePanel, cn, useToast } from "../ui";
import { useDebounce } from "../../hooks/useDebounce";
import { useMovementAction } from "../../hooks/useReconciliation";
import { useRentals } from "../../hooks/useRental";
import { useUfOn } from "../../hooks/useUfOn";
import { RentAmount } from "../rental/RentAmount";
import { rentalAddress } from "../rental/RentalSheet";
import { apiErrorMessage } from "../../utils/apiErrors";
import { formatMediumDate } from "../../utils/dates";
import { formatMoney } from "../../utils/formatters";
import { lateFee, rentalClause } from "../../utils/lateFees";
import { installmentLabel } from "../../utils/reconciliation";
import { amountOn, isEarlyUfPayment } from "../../utils/uf";
import type { BankMovement, PublicId, Rental, ScheduleItem } from "../../types/api";

interface AssignPanelProps {
  /** Abono a asignar; con null el panel está cerrado. */
  movement: BankMovement | null;
  onClose: () => void;
}

const pendingOf = (rental: Rental | null): ScheduleItem[] =>
  (rental?.schedule ?? []).filter((item) => !item.payment_date && !item.voided);

/**
 * Asignar a mano un abono: se elige el contrato y las cuotas pendientes que paga. Las cuotas deben ser de
 * un mismo contrato y sumar exactamente el monto del abono (el backend lo vuelve a revisar).
 */
export function AssignPanel({ movement, onClose }: AssignPanelProps) {
  const action = useMovementAction();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300);
  const rentals = useRentals({ filter: "todos", search: debounced, page: 1 });
  const [rental, setRental] = useState<Rental | null>(null);
  const [chosen, setChosen] = useState<PublicId[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRental(null);
    setChosen([]);
    setError(null);
    setSearch("");
  }, [movement]);

  const options = (rentals.data?.results ?? []).filter((r) => pendingOf(r).length > 0);
  // Una cuota en UF que el abono paga antes de vencer vale la UF del día del abono.
  const day = movement?.date ?? "";
  const early = pendingOf(rental).some((item) => isEarlyUfPayment(item, day));
  const ufOfDay = useUfOn(movement && early ? day : null);
  const clause = rental ? rentalClause(rental) : null;
  const pending = pendingOf(rental).map((item) => {
    const amount = amountOn(item, day, ufOfDay.data?.value) ?? item.amount;
    return { ...item, amount, fee: day ? lateFee(clause, item.due_date, day, amount) : 0 };
  });
  const picked = pending.filter((item) => chosen.includes(item.id));
  const total = picked.reduce((sum, item) => sum + item.amount, 0);
  // El abono puede traer la multa por atraso o solo el arriendo (y la multa queda como no cobrada).
  const totalWithFees = picked.reduce((sum, item) => sum + item.amount + item.fee, 0);
  const amount = movement?.amount ?? 0;
  const matches = chosen.length > 0 && (total === amount || totalWithFees === amount);

  const toggle = (id: PublicId) => setChosen((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!movement) return;
    if (!matches) {
      setError(`Elige cuotas que sumen ${formatMoney(amount)}: llevas ${formatMoney(total)}${
          totalWithFees > total ? ` (${formatMoney(totalWithFees)} con la multa)` : ""
        }.`);
      return;
    }
    try {
      await action.mutateAsync({ id: movement.id, action: "confirm", payments: chosen });
      toast.show(`Abono conciliado: ${formatMoney(amount)} · ${rental ? rentalAddress(rental) : ""}`);
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, "No se pudo asignar el abono. Intenta de nuevo."));
    }
  };

  return (
    <SidePanel
      open={movement != null}
      onClose={onClose}
      disableDismiss={action.isPending}
      label="Asignar abono"
      title={movement ? formatMoney(movement.amount) : ""}
      subtitle={movement ? `${formatMediumDate(movement.date)} · ${movement.description || "Sin glosa"}` : null}
      footer={
        movement ? (
          <>
            <Button type="submit" form="form-asignar" loading={action.isPending} disabled={!matches}>
              Registrar el pago
            </Button>
            <Button variant="outline" color="neutral" onClick={onClose} disabled={action.isPending}>
              Cancelar
            </Button>
          </>
        ) : null
      }
    >
      {movement ? (
        <form id="form-asignar" className="mt-8 space-y-6" noValidate onSubmit={submit}>
          {error ? <Alert severity="error">{error}</Alert> : null}
          <Autocomplete<Rental>
            label="Contrato"
            placeholder="Busca por arrendatario o dirección"
            options={options}
            loading={rentals.isFetching}
            value={rental}
            filterOptions={(list) => [...list]}
            onInputChange={setSearch}
            getOptionLabel={(r) => `${r.tenant_detail?.full_name ?? "Arrendatario"} · ${rentalAddress(r)}`}
            getOptionKey={(r) => r.id}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            noOptionsText="No hay contratos con cuotas pendientes."
            onChange={(r) => {
              setRental(r);
              setChosen([]);
              setError(null);
            }}
          />
          {rental ? (
            <fieldset>
              <legend className="mb-2 text-xs text-tinta-3">Cuotas pendientes que paga el abono</legend>
              <ul className="divide-y divide-linea border-y border-linea">
                {pending.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-4 py-2">
                    <Checkbox
                      checked={chosen.includes(item.id)}
                      onChange={() => toggle(item.id)}
                      label={installmentLabel(item)}
                      description={`Vence el ${formatMediumDate(item.due_date)}${item.fee ? ` · más ${formatMoney(item.fee)} de multa` : ""}`}
                    />
                    <RentAmount amount={item.amount} uf={item.amount_uf} />
                  </li>
                ))}
              </ul>
            </fieldset>
          ) : null}
          <Leaders>
            <LeaderRow label="Abono">
              <Money amount={amount} />
            </LeaderRow>
            <LeaderRow label="Cuotas elegidas" valueClassName={cn(chosen.length && !matches ? "text-ladrillo" : "")}>
              <Money amount={total} />
            </LeaderRow>
            {totalWithFees > total ? (
              <LeaderRow label="Con la multa por atraso" valueClassName={cn(!matches && "text-ladrillo")}>
                <Money amount={totalWithFees} />
              </LeaderRow>
            ) : null}
          </Leaders>
          <p className="text-xs leading-relaxed text-tinta-3">
            Las cuotas deben ser de un mismo contrato y sumar el monto exacto del abono, con la multa por atraso o sin
            ella. El pago queda registrado con la fecha del
            abono y como transferencia; después solo se puede anular el registro.
          </p>
        </form>
      ) : null}
    </SidePanel>
  );
}
