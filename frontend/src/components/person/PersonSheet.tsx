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
  cn,
  linkClasses,
  useToast,
} from "../ui";
import { useCanWrite } from "../../hooks/useMe";
import { useLandlordProperties } from "../../hooks/useProperties";
import { usePerson, usePersonActions, useTenantRentals, type PersonKind } from "../../hooks/usePeople";
import { RentAmount } from "../rental/RentAmount";
import { apiErrorMessage, sheetLoadError } from "../../utils/apiErrors";
import { MONTHS_ES_SHORT, dueLabel, formatMediumDate, formatShortDate } from "../../utils/dates";
import { paymentStatus } from "../../utils/installments";
import { propertyAddress } from "../../utils/property";
import { plural } from "../../utils/text";
import { rentalAddress } from "../rental/RentalSheet";
import { RiskSection } from "../risk/RiskSection";
import { SettlementsSection } from "./Settlements";
import type { LandlordSummary, Person, PublicId, Rental, TenantSummary } from "../../types/api";

interface PersonSheetProps {
  kind: PersonKind;
  /** Persona a mostrar; con null el panel está cerrado. */
  personId: PublicId | null;
  onClose: () => void;
  onEdit: (id: PublicId) => void;
  /** "Hoy" en la zona del usuario. */
  today: string;
}

/** Por qué no se puede eliminar (o null si se puede): propiedades a su nombre o contratos. */
export function deleteBlockReason(person: Person): string | null {
  if (person.type === "landlord") {
    const summary = person.summary as LandlordSummary | null;
    return summary?.properties
      ? `No se puede eliminar: tiene ${plural(summary.properties, "una propiedad", `${summary.properties} propiedades`)} a su nombre.`
      : null;
  }
  if (person.type === "tenant") {
    const summary = person.summary as TenantSummary | null;
    if (summary?.active_rental) return "No se puede eliminar: tiene un contrato vigente.";
    if (summary?.rentals) return "No se puede eliminar: tiene contratos en su historial.";
  }
  return null;
}

const Subtitle = ({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) => (
  <div className="mt-10 flex items-baseline justify-between gap-4">
    <h3 className="text-lg font-medium">{children}</h3>
    {aside ? <span className="text-xs text-tinta-3">{aside}</span> : null}
  </div>
);

/**
 * Ficha de un propietario o arrendatario: contacto, datos bancarios y sus propiedades o su
 * arriendo vigente con las cuotas. Eliminar se bloquea con la razón real.
 */
export function PersonSheet({ kind, personId, onClose, onEdit, today }: PersonSheetProps) {
  const person = usePerson(kind, personId);
  const { remove } = usePersonActions(kind);
  const toast = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const data = person.data;
  const landlord = kind === "propietarios";

  useEffect(() => setConfirmDelete(false), [personId]);

  const doRemove = async () => {
    if (!data) return;
    try {
      await remove.mutateAsync(data.id);
      toast.show(`${landlord ? "Propietario" : "Arrendatario"} eliminado.`);
      onClose();
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo eliminar."), { tone: "signal" });
      setConfirmDelete(false);
    }
  };

  const { canWrite, reason } = useCanWrite();
  let footer: React.ReactNode = null;
  if (!canWrite) {
    footer = <p className="w-full text-xs text-tinta-3">{reason}</p>;
  } else if (data && confirmDelete) {
    footer = (
      <>
        <p className="w-full text-sm">
          ¿Eliminar a {data.name} {data.surname}? Esta acción no se puede deshacer.
        </p>
        <Button color="danger" loading={remove.isPending} onClick={doRemove} autoFocus>
          Eliminar
        </Button>
        <Button variant="outline" color="neutral" disabled={remove.isPending} onClick={() => setConfirmDelete(false)}>
          Cancelar
        </Button>
      </>
    );
  } else if (data) {
    const blocked = deleteBlockReason(data);
    footer = (
      <>
        <Button variant="outline" color="neutral" onClick={() => onEdit(data.id)}>
          Editar
        </Button>
        <Button
          variant="outline"
          color="danger"
          className="ml-auto"
          disabled={Boolean(blocked)}
          onClick={() => setConfirmDelete(true)}
        >
          Eliminar
        </Button>
        {blocked ? <p className="w-full text-xs text-tinta-3">{blocked}</p> : null}
      </>
    );
  }

  return (
    <SidePanel
      open={personId != null}
      onClose={onClose}
      disableDismiss={remove.isPending}
      label={landlord ? "Ficha del propietario" : "Ficha del arrendatario"}
      title={data ? `${data.name} ${data.surname}` : person.isError ? "Persona" : "Cargando…"}
      subtitle={landlord ? "Propietario" : "Arrendatario"}
      footer={footer}
    >
      {person.isLoading ? (
        <LoadingBlock />
      ) : person.isError || !data ? (
        <Alert severity="error">{sheetLoadError(person.error, "la persona")}</Alert>
      ) : (
        <>
          <Leaders className="mt-8">
            <LeaderRow label="RUT" mono>
              {data.rut}
            </LeaderRow>
            <LeaderRow label="Email">
              <a href={`mailto:${data.email}`} className={linkClasses}>
                {data.email}
              </a>
            </LeaderRow>
            <LeaderRow label="Teléfono" mono>
              {data.phone || "—"}
            </LeaderRow>
          </Leaders>
          <Subtitle aside={landlord ? "para liquidaciones" : null}>Datos bancarios</Subtitle>
          <Leaders className="mt-3">
            <LeaderRow label="Banco">{data.bank_name}</LeaderRow>
            <LeaderRow label="Tipo de cuenta">{data.bank_account_type_display}</LeaderRow>
            <LeaderRow label="Número de cuenta" mono>
              {data.account_num}
            </LeaderRow>
          </Leaders>
          {landlord ? (
            <>
              <LandlordProperties person={data} />
              <SettlementsSection landlord={data} today={today} />
            </>
          ) : (
            <>
              <TenantRentals person={data} today={today} />
              <RiskSection personId={data.id} />
            </>
          )}
        </>
      )}
    </SidePanel>
  );
}

function LandlordProperties({ person }: { person: Person }) {
  const properties = useLandlordProperties(person.id);
  const summary = person.summary as LandlordSummary | null;
  const list = properties.data ?? [];
  return (
    <>
      <Subtitle aside={list.length ? plural(list.length, "1 propiedad", `${list.length} propiedades`) : null}>
        Propiedades
      </Subtitle>
      {properties.isLoading ? (
        <LoadingBlock />
      ) : list.length ? (
        <>
          <ul className="mt-2 text-sm">
            {list.map((p) => (
              <li key={p.id} className="flex items-baseline justify-between gap-4 border-b border-linea-2 py-2.5">
                <span>
                  <Link to={`/dashboard/propiedades?propiedad=${p.id}`} className={linkClasses}>
                    {propertyAddress(p)}
                  </Link>
                  <span className="mt-0.5 block text-xs text-tinta-3">
                    {p.town_name} · {p.current_rental ? `arrendada a ${p.current_rental.tenant.full_name}` : "disponible"}
                  </span>
                </span>
                {p.current_rental ? <RentAmount amount={p.current_rental.price_clp} uf={p.current_rental.price_uf} /> : <span className="text-tinta-3">—</span>}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-tinta-2">
            Sus arriendos vigentes suman <Money amount={summary?.monthly_rent ?? 0} className="text-tinta" /> al mes.
          </p>
        </>
      ) : (
        <p className="mt-3 text-sm text-tinta-3">No tiene propiedades a su nombre.</p>
      )}
    </>
  );
}

function TenantRentals({ person, today }: { person: Person; today: string }) {
  const rentals = useTenantRentals(person.id);
  const list = rentals.data ?? [];
  const current = list.find((r) => r.active);
  const previous = list.filter((r) => !r.active);
  if (rentals.isLoading) return <LoadingBlock />;
  return (
    <>
      <Subtitle>Arriendo vigente</Subtitle>
      {current ? (
        <CurrentRental rental={current} today={today} />
      ) : (
        <p className="mt-3 text-sm text-tinta-3">Sin arriendo vigente.</p>
      )}
      {previous.length ? (
        <>
          <Subtitle>Contratos anteriores</Subtitle>
          <ul className="mt-2 text-sm">
            {previous.map((r) => (
              <li key={r.id} className="flex items-baseline justify-between gap-4 border-b border-linea-2 py-2.5">
                <span>
                  <Link to={`/dashboard/arriendos?arriendo=${r.id}`} className={linkClasses}>
                    {rentalAddress(r)}
                  </Link>
                  <span className="mt-0.5 block text-xs text-tinta-3">
                    {formatMediumDate(r.start_date)} – {formatMediumDate(r.ended_on ?? r.end_date)}
                  </span>
                </span>
                <RentAmount amount={r.price_clp} uf={r.price_uf} />
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}

function CurrentRental({ rental, today }: { rental: Rental; today: string }) {
  const next = rental.next_installment;
  const late = next != null && next.due_date < today;
  return (
    <>
      <Leaders className="mt-3">
        <LeaderRow label="Propiedad">
          <Link to={`/dashboard/arriendos?arriendo=${rental.id}`} className={linkClasses}>
            {rentalAddress(rental)}
          </Link>
        </LeaderRow>
        <LeaderRow label="Arriendo mensual">
          <RentAmount amount={rental.price_clp} uf={rental.price_uf} />
        </LeaderRow>
        <LeaderRow label="Contrato">
          {formatMediumDate(rental.start_date)} – {formatMediumDate(rental.end_date)}
        </LeaderRow>
        {next ? (
          <LeaderRow label="Próxima cuota">
            <Cifra>{formatShortDate(next.due_date)}</Cifra> ·{" "}
            <span className={cn(late && "text-ladrillo")}>{dueLabel(next.due_date, today)}</span>
          </LeaderRow>
        ) : null}
      </Leaders>
      <InstallmentGrid
        className="mt-6"
        aria-label="Cuotas del contrato vigente"
        items={rental.schedule.map((p, i) => ({
          key: p.id,
          status: paymentStatus(p, today),
          label: MONTHS_ES_SHORT[Number(p.due_date.slice(5, 7)) - 1],
          description: `Cuota ${i + 1}, ${formatMediumDate(p.due_date)}`,
        }))}
      />
      <p className="mt-3 text-sm text-tinta-2">
        <Cifra>{rental.installments.paid}</Cifra> de <Cifra>{rental.installments.total}</Cifra>{" "}
        {plural(rental.installments.total, "pagada", "pagadas")}
        {rental.installments.overdue ? (
          <span className="text-ladrillo">
            {" · "}
            <Cifra>{rental.installments.overdue}</Cifra> {plural(rental.installments.overdue, "impaga", "impagas")}
          </span>
        ) : null}
      </p>
      <InstallmentLegend className="mt-3" />
    </>
  );
}
