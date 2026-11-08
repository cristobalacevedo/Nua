import React from "react";
import { Link } from "react-router-dom";
import {
  Alert,
  Cifra,
  InstallmentGrid,
  InstallmentLegend,
  LeaderRow,
  Leaders,
  LoadingBlock,
  Money,
  SidePanel,
  buttonClasses,
  cn,
  linkClasses,
} from "../ui";
import { useRental, useRentalPayments } from "../../hooks/useRental";
import {
  MONTHS_ES_SHORT,
  addDays,
  addMonths,
  dueLabel,
  formatDayMonth,
  formatLongDate,
  formatMediumDate,
  monthNameFromISO,
} from "../../utils/dates";
import { formatAddress } from "../../utils/formatters";
import { paymentStatus } from "../../utils/installments";
import { plural } from "../../utils/text";
import type { Payment, Rental } from "../../types/api";

interface RentalSheetProps {
  /** Contrato a mostrar; con null el panel está cerrado. */
  rentalId: number | null;
  onClose: () => void;
  /** "Hoy" en la zona del usuario (ISO), para el estado de las cuotas. */
  today: string;
}

const rentalAddress = (rental?: Rental) => {
  const place = rental?.property_detail;
  return place
    ? formatAddress({
        address: `${place.street_name} ${place.num1}`.trim(),
        unit: place.num2,
      })
    : "";
};

/**
 * Ficha de un arriendo en el panel lateral: condiciones del contrato y grilla de cuotas.
 * Es de solo lectura: finalizar, reactivar y eliminar llegan con la página Arriendos (fase 4).
 * El riesgo por contrato se mostrará cuando exista la evaluación guardada (B7).
 */
export function RentalSheet({ rentalId, onClose, today }: RentalSheetProps) {
  const rental = useRental(rentalId);
  const payments = useRentalPayments(rentalId);
  const data = rental.data;

  return (
    <SidePanel
      open={rentalId != null}
      onClose={onClose}
      label="Ficha del arriendo"
      title={data ? rentalAddress(data) : rental.isError ? "Arriendo" : "Cargando…"}
      subtitle={
        data?.property_detail ? (
          <>
            {data.property_detail.town_name} ·{" "}
            <Link to="/dashboard/propiedades" className={linkClasses}>
              ver propiedades
            </Link>
          </>
        ) : null
      }
      footer={
        rentalId != null ? (
          <>
            <Link to={`/dashboard/arriendos/${rentalId}/pagos`} className={buttonClasses()}>
              Ver pagos
            </Link>
            <Link to="/dashboard/arriendos" className={cn(linkClasses, "text-sm")}>
              Gestionar en Arriendos
            </Link>
          </>
        ) : null
      }
    >
      {rental.isLoading ? (
        <LoadingBlock />
      ) : rental.isError || !data ? (
        <Alert severity="error">No se pudo cargar el contrato. Intenta de nuevo en unos segundos.</Alert>
      ) : (
        <RentalDetails rental={data} payments={payments.data} paymentsState={payments} today={today} />
      )}
    </SidePanel>
  );
}

function RentalDetails({
  rental,
  payments,
  paymentsState,
  today,
}: {
  rental: Rental;
  payments?: Payment[];
  paymentsState: { isLoading: boolean; isError: boolean };
  today: string;
}) {
  const endDate = addMonths(rental.start_date, rental.duration_months);
  const dueDay = Number(rental.start_date.slice(8, 10));
  const installments = [...(payments ?? [])].sort((a, b) =>
    a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : a.id - b.id,
  );
  const overdue = installments.find((p) => paymentStatus(p, today) === "overdue");

  let note: React.ReactNode = null;
  if (overdue) {
    note = (
      <Alert severity="warning">
        La cuota de {monthNameFromISO(overdue.due_date)} venció el {formatDayMonth(overdue.due_date)} y lleva{" "}
        {dueLabel(overdue.due_date, today)}.
      </Alert>
    );
  } else if (!rental.active) {
    note = <Alert severity="info">Contrato finalizado.</Alert>;
  } else if (rental.start_date > today) {
    note = (
      <Alert severity="info">El contrato parte el {formatDayMonth(rental.start_date)}; ese día vence la primera cuota.</Alert>
    );
  } else if (endDate < today) {
    note = (
      <Alert severity="info">
        El plazo del contrato terminó el {formatLongDate(endDate)} y sigue vigente. Finalízalo o crea uno nuevo para renovarlo.
      </Alert>
    );
  } else if (endDate <= addDays(today, 30)) {
    note = (
      <Alert severity="info">
        El contrato termina el {formatDayMonth(endDate)}. Falta decidir si se renueva (con un contrato nuevo) o se publica la
        propiedad.
      </Alert>
    );
  }

  return (
    <div>
      {note ? <div className="mt-6">{note}</div> : null}
      <Leaders className="mt-8">
        <LeaderRow label="Arrendatario">{rental.tenant_detail?.full_name ?? "—"}</LeaderRow>
        <LeaderRow label="RUT" mono>
          {rental.tenant_detail?.rut ?? "—"}
        </LeaderRow>
        <LeaderRow label="Propietario">{rental.property_detail?.landlord?.full_name ?? "—"}</LeaderRow>
        <LeaderRow label="Contrato">
          {formatMediumDate(rental.start_date)} – {formatMediumDate(endDate)}
        </LeaderRow>
        <LeaderRow label="Duración">
          <Cifra>{rental.duration_months}</Cifra> meses
        </LeaderRow>
        <LeaderRow label="Arriendo mensual">
          <Money amount={rental.price_clp} />
        </LeaderRow>
        {rental.is_prorated && rental.prorated_amount ? (
          <LeaderRow label="Primera cuota (prorrateada)">
            <Money amount={rental.prorated_amount} />
          </LeaderRow>
        ) : null}
        <LeaderRow label="Vencimiento">
          día <Cifra>{dueDay}</Cifra> de cada mes
          {dueDay > 28 ? ", o el último día si el mes es más corto" : ""}
        </LeaderRow>
        <LeaderRow label="Método de pago">{rental.payment_method}</LeaderRow>
      </Leaders>

      <div className="mt-10 flex items-baseline justify-between gap-4">
        <h3 className="text-lg font-medium">Cuotas</h3>
        <span className="text-xs text-tinta-3">
          {formatMediumDate(rental.start_date)} – {formatMediumDate(endDate)}
        </span>
      </div>
      {paymentsState.isLoading ? (
        <LoadingBlock />
      ) : paymentsState.isError ? (
        <Alert severity="error" className="mt-4">
          No se pudieron cargar las cuotas.
        </Alert>
      ) : (
        <InstallmentSummary installments={installments} today={today} />
      )}

      <p className="mt-10 text-xs leading-relaxed text-tinta-3">
        Las condiciones del contrato no se editan. Para cambiar el monto, la duración o las fechas se finaliza este contrato y se
        crea uno nuevo.
      </p>
    </div>
  );
}

function InstallmentSummary({ installments, today }: { installments: Payment[]; today: string }) {
  const statuses = installments.map((p) => paymentStatus(p, today));
  const paid = statuses.filter((s) => s === "ok" || s === "late").length;
  const late = statuses.filter((s) => s === "late").length;
  const unpaid = statuses.filter((s) => s === "overdue").length;
  return (
    <>
      <InstallmentGrid
        className="mt-4"
        aria-label="Cuotas del contrato"
        items={installments.map((p, i) => ({
          key: p.id,
          status: statuses[i],
          label: MONTHS_ES_SHORT[Number(p.due_date.slice(5, 7)) - 1],
          description: `Cuota ${i + 1}, ${formatMediumDate(p.due_date)}`,
        }))}
      />
      <p className="mt-3 text-sm text-tinta-2">
        <Cifra>{paid}</Cifra> de <Cifra>{installments.length}</Cifra> {plural(installments.length, "pagada", "pagadas")}
        {late ? (
          <>
            {" · "}
            <Cifra>{late}</Cifra> con atraso
          </>
        ) : null}
        {unpaid ? (
          <span className="text-ladrillo">
            {" · "}
            <Cifra>{unpaid}</Cifra> {plural(unpaid, "impaga", "impagas")}
          </span>
        ) : null}
      </p>
      <InstallmentLegend className="mt-3" />
    </>
  );
}
