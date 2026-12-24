import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Alert,
  Button,
  Cifra,
  InstallmentGrid,
  InstallmentLegend,
  LeaderRow,
  Leaders,
  LoadingBlock,
  Money,
  SidePanel,
  buttonClasses,
  linkClasses,
  useToast,
} from "../ui";
import { useCanWrite } from "../../hooks/useMe";
import { useRental, useRentalActions } from "../../hooks/useRental";
import { RentalHistory } from "./RentalHistory";
import { RiskSection } from "../risk/RiskSection";
import { MONTHS_ES_SHORT, dueLabel, formatDayMonth, formatLongDate, formatMediumDate, monthNameFromISO } from "../../utils/dates";
import { apiErrorMessage, sheetLoadError } from "../../utils/apiErrors";
import { formatAddress, formatMoney } from "../../utils/formatters";
import { paymentStatus } from "../../utils/installments";
import { formatUfValue } from "../../utils/property";
import { clauseText, rentalClause } from "../../utils/lateFees";
import { plural } from "../../utils/text";
import type { PublicId, Rental } from "../../types/api";

interface RentalSheetProps {
  /** Contrato a mostrar; con null el panel está cerrado. */
  rentalId: PublicId | null;
  onClose: () => void;
  /** "Hoy" en la zona del usuario (ISO), para el estado de las cuotas. */
  today: string;
}

type Confirm = "finalize" | "reactivate" | "delete" | null;

export const rentalAddress = (rental?: Rental) => {
  const place = rental?.property_detail;
  return place ? formatAddress({ address: `${place.street_name} ${place.num1}`.trim(), unit: place.num2 }) : "";
};

/**
 * Ficha de un arriendo en el panel lateral: condiciones del contrato, cuotas y acciones con las
 * reglas del backend. Finalizar deja la propiedad disponible y las cuotas que vencen desde ese día
 * sin efecto; reactivar las devuelve; eliminar solo se puede si no hay pagos registrados.
 * El riesgo por contrato se mostrará cuando exista la evaluación guardada (B7).
 */
export function RentalSheet({ rentalId, onClose, today }: RentalSheetProps) {
  const rental = useRental(rentalId);
  const { setActive, remove } = useRentalActions();
  const toast = useToast();
  const [confirm, setConfirm] = useState<Confirm>(null);
  const data = rental.data;
  const busy = setActive.isPending || remove.isPending;

  useEffect(() => setConfirm(null), [rentalId]);

  const run = async (action: Exclude<Confirm, null>) => {
    if (!data) return;
    try {
      if (action === "delete") {
        await remove.mutateAsync(data.id);
        toast.show("Contrato eliminado. La propiedad quedó disponible.");
        onClose();
      } else {
        await setActive.mutateAsync({ id: data.id, active: action === "reactivate" });
        toast.show(action === "finalize" ? "Contrato finalizado. La propiedad quedó disponible." : "Contrato reactivado.");
      }
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo completar la acción. Intenta de nuevo."), { tone: "signal" });
    } finally {
      setConfirm(null);
    }
  };

  const paid = data?.installments.paid ?? 0;
  const confirmText: Record<Exclude<Confirm, null>, [string, string]> = {
    finalize: [
      "¿Finalizar el contrato hoy? La propiedad quedará disponible y las cuotas que vencen desde hoy quedarán sin efecto.",
      "Finalizar",
    ],
    reactivate: [
      "¿Reactivar el contrato? La propiedad volverá a quedar arrendada y sus cuotas pendientes se vuelven a cobrar.",
      "Reactivar",
    ],
    delete: ["¿Eliminar el contrato y sus cuotas? Esta acción no se puede deshacer.", "Eliminar"],
  };

  const { canWrite, reason } = useCanWrite();
  let footer: React.ReactNode = null;
  if (!canWrite) {
    footer = <p className="w-full text-xs text-tinta-3">{reason}</p>;
  } else if (data && confirm) {
    footer = (
      <>
        <p className="w-full text-sm">{confirmText[confirm][0]}</p>
        <Button color={confirm === "delete" ? "danger" : "primary"} loading={busy} onClick={() => run(confirm)} autoFocus>
          {confirmText[confirm][1]}
        </Button>
        <Button variant="outline" color="neutral" disabled={busy} onClick={() => setConfirm(null)}>
          Cancelar
        </Button>
      </>
    );
  } else if (data) {
    footer = (
      <>
        <Link to={`/dashboard/arriendos/${data.id}/pagos`} className={buttonClasses()}>
          Ver pagos
        </Link>
        {data.active ? (
          <Button variant="outline" color="neutral" onClick={() => setConfirm("finalize")}>
            Finalizar contrato
          </Button>
        ) : (
          <Button variant="outline" color="neutral" onClick={() => setConfirm("reactivate")}>
            Reactivar
          </Button>
        )}
        <Button variant="outline" color="danger" className="ml-auto" disabled={paid > 0} onClick={() => setConfirm("delete")}>
          Eliminar
        </Button>
        {paid > 0 ? (
          <p className="w-full text-xs text-tinta-3">
            No se puede eliminar: tiene {paid === 1 ? "un pago registrado" : `${paid} pagos registrados`}. Para cerrarlo,
            finalízalo.
          </p>
        ) : null}
      </>
    );
  }

  return (
    <SidePanel
      open={rentalId != null}
      onClose={onClose}
      disableDismiss={busy}
      label="Ficha del arriendo"
      title={data ? rentalAddress(data) : rental.isError ? "Arriendo" : "Cargando…"}
      subtitle={
        data?.property_detail ? (
          <>
            {data.property_detail.town_name} ·{" "}
            <Link to={`/dashboard/propiedades?propiedad=${data.property_detail.id}`} className={linkClasses}>
              ver propiedad
            </Link>
          </>
        ) : null
      }
      footer={footer}
    >
      {rental.isLoading ? (
        <LoadingBlock />
      ) : rental.isError || !data ? (
        <Alert severity="error">{sheetLoadError(rental.error, "el contrato")}</Alert>
      ) : (
        <RentalDetails rental={data} today={today} />
      )}
    </SidePanel>
  );
}

function RentalDetails({ rental, today }: { rental: Rental; today: string }) {
  const clause = rentalClause(rental);
  const dueDay = Number(rental.start_date.slice(8, 10));
  const overdue = rental.schedule.find((p) => paymentStatus(p, today) === "overdue");

  let note: React.ReactNode = null;
  if (overdue) {
    note = (
      <Alert severity="warning">
        La cuota de {monthNameFromISO(overdue.due_date)} venció el {formatDayMonth(overdue.due_date)} y lleva{" "}
        {dueLabel(overdue.due_date, today)}.
        {overdue.late_fee_due ? ` La multa va en ${formatMoney(overdue.late_fee_due)}.` : ""}
      </Alert>
    );
  } else if (!rental.active) {
    note = (
      <Alert severity="info">
        Contrato finalizado{rental.ended_on ? ` el ${formatLongDate(rental.ended_on)}` : ""}.
        {rental.installments.voided
          ? ` ${plural(rental.installments.voided, "La cuota que vencía después quedó", "Las cuotas que vencían después quedaron")} sin efecto.`
          : ""}
      </Alert>
    );
  } else if (rental.status === "upcoming") {
    note = (
      <Alert severity="info">El contrato parte el {formatDayMonth(rental.start_date)}; ese día vence la primera cuota.</Alert>
    );
  } else if (rental.status === "ending" && rental.end_date < today) {
    note = (
      <Alert severity="info">
        El plazo del contrato terminó el {formatLongDate(rental.end_date)} y sigue vigente. Finalízalo o crea uno nuevo para
        renovarlo.
      </Alert>
    );
  } else if (rental.status === "ending") {
    note = (
      <Alert severity="info">
        El contrato termina el {formatDayMonth(rental.end_date)}. Falta decidir si se renueva (con un contrato nuevo) o se publica
        la propiedad.
      </Alert>
    );
  }

  return (
    <div>
      {note ? <div className="mt-6">{note}</div> : null}
      <Leaders className="mt-8">
        <LeaderRow label="Arrendatario">
          {rental.tenant_detail ? (
            <Link to={`/dashboard/personas?tipo=arrendatarios&persona=${rental.tenant_detail.id}`} className={linkClasses}>
              {rental.tenant_detail.full_name}
            </Link>
          ) : (
            "—"
          )}
        </LeaderRow>
        <LeaderRow label="RUT" mono>
          {rental.tenant_detail?.rut ?? "—"}
        </LeaderRow>
        <LeaderRow label="Propietario">
          {rental.property_detail?.landlord ? (
            <Link
              to={`/dashboard/personas?tipo=propietarios&persona=${rental.property_detail.landlord.id}`}
              className={linkClasses}
            >
              {rental.property_detail.landlord.full_name}
            </Link>
          ) : (
            "—"
          )}
        </LeaderRow>
        <LeaderRow label="Contrato">
          {formatMediumDate(rental.start_date)} – {formatMediumDate(rental.end_date)}
        </LeaderRow>
        <LeaderRow label="Duración">
          <Cifra>{rental.duration_months}</Cifra> meses
        </LeaderRow>
        <LeaderRow label="Arriendo mensual">
          {rental.is_uf ? <Cifra>{formatUfValue(rental.price_uf)}</Cifra> : <Money amount={rental.price_clp} />}
        </LeaderRow>
        {rental.is_uf && rental.active ? (
          <LeaderRow label="Con la UF de hoy">
            <Money amount={rental.price_clp} />
          </LeaderRow>
        ) : null}
        {rental.is_prorated && (rental.prorated_amount || rental.prorated_uf) ? (
          <LeaderRow label="Primera cuota (prorrateada)">
            <Cifra>{rental.is_uf ? formatUfValue(rental.prorated_uf) : formatMoney(rental.prorated_amount)}</Cifra>
          </LeaderRow>
        ) : null}
        <LeaderRow label="Vencimiento">
          día <Cifra>{dueDay}</Cifra> de cada mes{dueDay > 28 ? ", o el último día si el mes es más corto" : ""}
        </LeaderRow>
        <LeaderRow label="Método de pago">{rental.payment_method}</LeaderRow>
        <LeaderRow label="Multa por atraso">{clause ? clauseText(clause) : "sin multa"}</LeaderRow>
        {rental.payment_code ? (
          <LeaderRow label="Código de pago" mono>
            {rental.payment_code}
          </LeaderRow>
        ) : null}
      </Leaders>
      {rental.is_uf ? (
        <p className="mt-2 text-xs leading-relaxed text-tinta-3">
          Cada cuota se cobra en pesos con la UF del día en que vence; si se paga antes, con la UF del día del pago. Pagarla
          con atraso no cambia el monto.
        </p>
      ) : null}
      {rental.payment_code ? (
        <p className="mt-2 text-xs leading-relaxed text-tinta-3">
          Pídele al arrendatario que escriba el código en el comentario de su transferencia: la conciliación por cartola lo
          reconoce y sugiere esta cuota.
        </p>
      ) : null}

      <div className="mt-10 flex items-baseline justify-between gap-4">
        <h3 className="text-lg font-medium">Cuotas</h3>
        <span className="text-xs text-tinta-3">
          {formatMediumDate(rental.start_date)} – {formatMediumDate(rental.end_date)}
        </span>
      </div>
      <InstallmentGrid
        className="mt-4"
        aria-label="Cuotas del contrato"
        items={rental.schedule.map((p, i) => ({
          key: p.id,
          status: paymentStatus(p, today),
          label: MONTHS_ES_SHORT[Number(p.due_date.slice(5, 7)) - 1],
          description: `Cuota ${i + 1}, ${formatMediumDate(p.due_date)}`,
        }))}
      />
      <InstallmentCounts rental={rental} />
      <InstallmentLegend className="mt-3" showVoided={rental.installments.voided > 0} />

      <RiskSection rentalId={rental.id} personId={rental.tenant} />
      <RentalHistory rentalId={rental.id} />

      <p className="mt-10 text-xs leading-relaxed text-tinta-3">
        Las condiciones del contrato no se editan. Para cambiar el monto, la duración o las fechas se finaliza este contrato y se
        crea uno nuevo.
      </p>
    </div>
  );
}

function InstallmentCounts({ rental }: { rental: Rental }) {
  const { total, paid, paid_late, overdue, voided } = rental.installments;
  return (
    <p className="mt-3 text-sm text-tinta-2">
      <Cifra>{paid}</Cifra> de <Cifra>{total}</Cifra> {plural(total, "pagada", "pagadas")}
      {paid_late ? (
        <>
          {" · "}
          <Cifra>{paid_late}</Cifra> con atraso
        </>
      ) : null}
      {overdue ? (
        <span className="text-ladrillo">
          {" · "}
          <Cifra>{overdue}</Cifra> {plural(overdue, "impaga", "impagas")}
        </span>
      ) : null}
      {voided ? (
        <>
          {" · "}
          <Cifra>{voided}</Cifra> sin efecto
        </>
      ) : null}
    </p>
  );
}
