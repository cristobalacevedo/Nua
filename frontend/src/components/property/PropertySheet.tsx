import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Alert,
  Button,
  Cifra,
  LeaderRow,
  Leaders,
  LoadingBlock,
  Money,
  Select,
  TextField,
  SidePanel,
  buttonClasses,
  cn,
  linkClasses,
  useToast,
} from "../ui";
import { useUf } from "../../hooks/useDashboard";
import { useRegions } from "../../hooks/useCoreData";
import { useMe, writeAccess } from "../../hooks/useMe";
import { useProperty, usePropertyActions, usePropertyHistory } from "../../hooks/useProperties";
import { useAgents } from "../../hooks/useUsers";
import { PrivateImage } from "../PrivateFile";
import { RentAmount } from "../rental/RentAmount";
import { roleLabel } from "../../utils/roles";
import { apiErrorMessage, sheetLoadError } from "../../utils/apiErrors";
import { daysAgoLabel, formatDayMonth, formatLongDate, formatMediumDate } from "../../utils/dates";
import { RENTAL_STATUS_LABEL } from "../../utils/installments";
import { BUILDING_EXTRAS, PROPERTY_EXTRAS, formatPercent, formatUfValue, propertyAddress, propertyValue } from "../../utils/property";
import { plural } from "../../utils/text";
import { categoryLabel } from "../../utils/expenses";
import type { Profile, Property, PublicId } from "../../types/api";

export const personLink = (kind: "propietarios" | "arrendatarios", id: PublicId) =>
  `/dashboard/personas?tipo=${kind}&persona=${id}`;

interface PropertySheetProps {
  /** Propiedad a mostrar; con null el panel está cerrado. */
  propertyId: PublicId | null;
  onClose: () => void;
  /** Sin onEdit (el Invitado solo consulta), la ficha no ofrece editar, eliminar ni subir fotos. */
  onEdit?: (id: PublicId) => void;
  /** "Hoy" en la zona del usuario. */
  today: string;
}

/**
 * Ficha de una propiedad (anexos/mockup/libro/fichas.js): estado, características, valor en UF y en
 * pesos con la UF de hoy, propietario, contratos, gastos y fotos. Solo se elimina si nunca tuvo
 * contratos (la API lo impide con PROTECT); si no, se explica por qué. En una persona jurídica muestra
 * el corredor a cargo; el titular, los administradores y los supervisores lo cambian aquí mismo.
 */
export function PropertySheet({ propertyId, onClose, onEdit, today }: PropertySheetProps) {
  const property = useProperty(propertyId);
  const me = useMe().data;
  const { reason } = writeAccess(me);
  const actions = usePropertyActions();
  const toast = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiveReason, setArchiveReason] = useState("");
  const data = property.data;
  // Una archivada no se edita (se desarchiva primero); sin onEdit (solo lectura) tampoco.
  const canWrite = onEdit != null;
  const editable = canWrite && !data?.archived_at;

  useEffect(() => {
    setConfirmDelete(false);
    setConfirmArchive(false);
    setArchiveReason("");
  }, [propertyId]);

  const archive = async () => {
    if (!data) return;
    try {
      await actions.archive.mutateAsync({ id: data.id, reason: archiveReason.trim() });
      toast.show(`${propertyAddress(data)} quedó archivada. Liberaste un cupo de tu plan.`);
      setConfirmArchive(false);
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo archivar la propiedad."), { tone: "signal" });
      setConfirmArchive(false);
    }
  };

  const unarchive = async () => {
    if (!data) return;
    try {
      await actions.unarchive.mutateAsync(data.id);
      toast.show(`${propertyAddress(data)} volvió a la cartera.`);
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo desarchivar la propiedad."), { tone: "signal" });
    }
  };

  const remove = async () => {
    if (!data) return;
    try {
      await actions.remove.mutateAsync(data.id);
      toast.show("Propiedad eliminada.");
      onClose();
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo eliminar la propiedad."), {
        tone: "signal",
      });
      setConfirmDelete(false);
    }
  };

  const archiving = actions.archive.isPending || actions.unarchive.isPending;
  let footer: React.ReactNode = null;
  if (data && !canWrite) {
    footer = reason ? <p className="w-full text-xs text-tinta-3">{reason}</p> : null;
  } else if (data && data.archived_at) {
    footer = (
      <>
        <Button onClick={unarchive} loading={actions.unarchive.isPending}>
          Desarchivar
        </Button>
        <p className="w-full text-xs text-tinta-3">Al desarchivarla vuelve a contar para el límite de tu plan.</p>
      </>
    );
  } else if (data && confirmArchive) {
    footer = (
      <>
        <p className="w-full text-sm">
          ¿Archivar {propertyAddress(data)}? Sale de las listas y deja de contar para el límite de tu plan. Conserva sus
          contratos, cuotas y gastos, y puedes desarchivarla después.
        </p>
        <div className="w-full">
          <TextField
            label={
              <>
                Motivo <span className="text-tinta-3">· opcional</span>
              </>
            }
            placeholder="Por ejemplo: el propietario la vendió"
            value={archiveReason}
            maxLength={255}
            onChange={(e) => setArchiveReason(e.target.value)}
          />
        </div>
        <Button onClick={archive} loading={actions.archive.isPending} autoFocus>
          Archivar
        </Button>
        <Button variant="outline" color="neutral" disabled={archiving} onClick={() => setConfirmArchive(false)}>
          Cancelar
        </Button>
      </>
    );
  } else if (data && confirmDelete) {
    footer = (
      <>
        <p className="w-full text-sm">¿Eliminar la propiedad y sus fotos? Esta acción no se puede deshacer.</p>
        <Button color="danger" loading={actions.remove.isPending} onClick={remove} autoFocus>
          Eliminar
        </Button>
        <Button variant="outline" color="neutral" disabled={actions.remove.isPending} onClick={() => setConfirmDelete(false)}>
          Cancelar
        </Button>
      </>
    );
  } else if (data && onEdit) {
    const blocked = data.rentals_count > 0;
    const rented = data.current_rental;
    footer = (
      <>
        {data.available && data.active ? (
          <Link to={`/dashboard/arriendos?nuevo=1&propiedad=${data.id}`} className={buttonClasses()}>
            Nuevo arriendo
          </Link>
        ) : null}
        <Button variant="outline" color="neutral" onClick={() => onEdit(data.id)}>
          Editar
        </Button>
        <Button variant="outline" color="neutral" className="ml-auto" disabled={Boolean(rented)} onClick={() => setConfirmArchive(true)}>
          Archivar
        </Button>
        <Button variant="outline" color="danger" disabled={blocked} onClick={() => setConfirmDelete(true)}>
          Eliminar
        </Button>
        {rented ? (
          <p className="w-full text-xs text-tinta-3">
            No se puede archivar: tiene un contrato {rented.status === "upcoming" ? "por comenzar" : "vigente"}
            {rented.end_date ? ` hasta el ${formatMediumDate(rented.end_date)}` : ""}.
          </p>
        ) : null}
        {blocked ? (
          <p className="w-full text-xs text-tinta-3">
            No se puede eliminar: tiene{" "}
            {plural(data.rentals_count, "un contrato asociado", `${data.rentals_count} contratos asociados`)}.
          </p>
        ) : null}
      </>
    );
  }

  return (
    <SidePanel
      open={propertyId != null}
      onClose={onClose}
      disableDismiss={actions.remove.isPending || archiving}
      label="Ficha de la propiedad"
      title={data ? propertyAddress(data) : property.isError ? "Propiedad" : "Cargando…"}
      subtitle={data ? <RegionLine property={data} /> : null}
      footer={footer}
    >
      {property.isLoading ? (
        <LoadingBlock />
      ) : property.isError || !data ? (
        <Alert severity="error">{sheetLoadError(property.error, "la propiedad")}</Alert>
      ) : (
        <PropertyDetails property={data} today={today} me={me} canWrite={editable} />
      )}
    </SidePanel>
  );
}

function RegionLine({ property }: { property: Property }) {
  const regions = useRegions();
  const region = (regions.data as { id: number; name: string }[] | undefined)?.find((r) => r.id === property.town_detail?.region);
  return (
    <>
      {property.town_name}
      {region ? ` · ${region.name}` : ""}
    </>
  );
}

const Subtitle = ({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) => (
  <div className="mt-10 flex items-baseline justify-between gap-4">
    <h3 className="text-lg font-medium">{children}</h3>
    {aside ? <span className="text-xs text-tinta-3">{aside}</span> : null}
  </div>
);

function PropertyDetails({
  property,
  today,
  me,
  canWrite,
}: {
  property: Property;
  today: string;
  me?: Profile;
  canWrite: boolean;
}) {
  const uf = useUf();
  const { rentals, expenses } = usePropertyHistory(property.id);
  const value = propertyValue(property, uf.data?.value);
  const extras = PROPERTY_EXTRAS.filter((e) => property[e.field]).map((e) => e.label);
  const building = BUILDING_EXTRAS.filter((e) => property[e.field]).map((e) => e.label);
  const current = property.current_rental;
  const expenseTotal = (expenses.data ?? []).reduce((total, e) => total + e.amount, 0);

  let note: React.ReactNode;
  if (property.archived_at) {
    note = (
      <>
        Archivada el {formatLongDate(property.archived_at.slice(0, 10))}
        {property.archive_reason ? `: ${property.archive_reason.replace(/\.?$/, ".")}` : "."} No aparece en las listas ni
        cuenta para el límite de tu plan. Conserva su historial.
      </>
    );
  } else if (current) {
    note = (
      <>
        Arrendada a{" "}
        <Link to={personLink("arrendatarios", current.tenant.id)} className={linkClasses}>
          {current.tenant.full_name}
        </Link>{" "}
        {current.status === "upcoming"
          ? `desde el ${formatDayMonth(current.start_date)}`
          : current.end_date
            ? `hasta el ${formatLongDate(current.end_date)}`
            : ""}
        .
      </>
    );
  } else if (!property.active) {
    note = "Propiedad inactiva: no aparece para nuevos contratos.";
  } else if (property.available_since) {
    note = `Disponible desde el ${formatDayMonth(property.available_since)} (${daysAgoLabel(property.available_since, today)}).`;
  } else {
    note = "Disponible.";
  }

  return (
    <div>
      <Alert severity="info" className="mt-6">
        {note}
      </Alert>
      <Leaders className="mt-8">
        <LeaderRow label="Tipo">{property.property_type_name}</LeaderRow>
        <LeaderRow label="Superficie">
          <Cifra>{property.size}</Cifra> m²
        </LeaderRow>
        {property.room_qty != null ? (
          <LeaderRow label="Dormitorios" mono>
            {property.room_qty}
          </LeaderRow>
        ) : null}
        {property.bath_qty != null ? (
          <LeaderRow label="Baños" mono>
            {property.bath_qty}
          </LeaderRow>
        ) : null}
        {property.floor ? (
          <LeaderRow label="Piso" mono>
            {property.floor}
          </LeaderRow>
        ) : null}
        <LeaderRow label="Estacionamientos" mono>
          {property.parking_qty ?? 0}
        </LeaderRow>
        <LeaderRow label="Bodegas" mono>
          {property.storage_qty ?? 0}
        </LeaderRow>
        <LeaderRow label="Rol SII" mono>
          {property.rol_sii || "—"}
        </LeaderRow>
        {/* Primero el valor ingresado, tal cual; debajo, el otro con la UF de hoy. */}
        <LeaderRow label="Valor" mono>
          {value.main === "clp" ? <Money amount={value.clp} /> : value.uf != null ? formatUfValue(value.uf) : "—"}
        </LeaderRow>
        {value.main === "clp" ? (
          <LeaderRow label="En UF, a la UF de hoy" mono valueClassName="text-tinta-3">
            {value.uf != null ? formatUfValue(value.uf) : "—"}
          </LeaderRow>
        ) : value.main === "uf" ? (
          <LeaderRow label="En pesos, a la UF de hoy" valueClassName="text-tinta-3">
            {value.clp != null ? <Money amount={value.clp} /> : "—"}
          </LeaderRow>
        ) : null}
      </Leaders>

      <Subtitle>Características</Subtitle>
      <p className="mt-3 text-sm text-tinta-2">{extras.length ? extras.join(" · ") : "Sin características adicionales."}</p>
      {building.length ? (
        <p className="mt-1 text-sm text-tinta-2">
          <span className="text-tinta-3">Edificio:</span> {building.join(" · ")}
        </p>
      ) : null}

      <Subtitle>Propietario</Subtitle>
      <p className="mt-3 text-sm">
        <Link to={personLink("propietarios", property.landlord)} className={linkClasses}>
          {property.landlord_name}
        </Link>
        <span className="mt-0.5 block text-xs text-tinta-3">
          Comisión de administración: {formatPercent(property.management_fee_percent) ?? "sin comisión"}
        </span>
      </p>

      {me?.organization?.kind === "legal" ? <AgentSection property={property} me={me} canWrite={canWrite} /> : null}

      <Subtitle
        aside={rentals.data?.length ? plural(rentals.data.length, "1 contrato", `${rentals.data.length} contratos`) : null}
      >
        Contratos
      </Subtitle>
      {rentals.isLoading ? (
        <LoadingBlock />
      ) : rentals.data?.length ? (
        <ul className="mt-2 text-sm">
          {rentals.data.map((r) => (
            <li key={r.id} className="flex items-baseline justify-between gap-4 border-b border-linea-2 py-2.5">
              <span>
                <Link to={`/dashboard/arriendos?arriendo=${r.id}`} className={linkClasses}>
                  {r.tenant_detail?.full_name ?? "Arrendatario"}
                </Link>
                <span className="mt-0.5 block text-xs text-tinta-3">
                  {formatMediumDate(r.start_date)} – {formatMediumDate(r.end_date)} ·{" "}
                  {RENTAL_STATUS_LABEL[r.status].toLowerCase()}
                </span>
              </span>
              <RentAmount amount={r.price_clp} uf={r.price_uf} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-tinta-3">Todavía no tiene contratos.</p>
      )}

      <Subtitle
        aside={
          expenses.data?.length ? (
            <>
              total <Money amount={expenseTotal} />
            </>
          ) : null
        }
      >
        Gastos
      </Subtitle>
      {expenses.isLoading ? (
        <LoadingBlock />
      ) : expenses.data?.length ? (
        <ul className="mt-2 text-sm">
          {expenses.data.map((e) => (
            <li key={e.id} className="flex items-baseline justify-between gap-4 border-b border-linea-2 py-2.5">
              <span>
                {e.description}
                <span className="mt-0.5 block text-xs text-tinta-3">
                  {formatMediumDate(e.date)} · {categoryLabel(e.category)}
                </span>
              </span>
              <Money amount={e.amount} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-tinta-3">Sin gastos registrados.</p>
      )}

      <Photos property={property} canWrite={canWrite} />
    </div>
  );
}

/**
 * Corredor a cargo (plan de la consola, 4.5). El titular, los administradores y los supervisores lo
 * cambian con el selector; el resto lo ve como texto. Con "solo las propias", solo esa persona (y
 * quienes ven todo) ve la propiedad.
 */
function AgentSection({ property, me, canWrite }: { property: Property; me: Profile; canWrite: boolean }) {
  const canAssign = canWrite && me.permissions.assign_agents && property.active;
  const agents = useAgents({ enabled: canAssign });
  const { update } = usePropertyActions();
  const toast = useToast();
  const agent = property.agent_detail;
  const ownOnly = me.organization?.property_access === "assigned";

  const change = async (value: string) => {
    if (!value) return;
    try {
      const saved = await update.mutateAsync({
        id: property.id,
        data: { agent: value },
      });
      toast.show(`Ahora está a cargo de ${saved.agent_detail?.full_name ?? "esa persona"}.`);
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo cambiar el corredor a cargo."), { tone: "signal" });
    }
  };

  if (!canAssign) {
    return (
      <>
        <Subtitle>Corredor a cargo</Subtitle>
        <p className="mt-3 text-sm">
          {agent ? (
            <>
              {agent.full_name}
              {agent.id === me.id ? <span className="text-tinta-3"> (tú)</span> : null}
            </>
          ) : (
            <span className="text-ladrillo">Sin corredor a cargo</span>
          )}
        </p>
      </>
    );
  }
  return (
    <>
      <Subtitle>Corredor a cargo</Subtitle>
      <div className="mt-3">
        <Select
          aria-label="Corredor a cargo"
          value={agent ? String(agent.id) : ""}
          onChange={(e) => change(e.target.value)}
          disabled={update.isPending || agents.isLoading}
          helperText={
            ownOnly
              ? "La corredora usa «solo las propias»: solo esta persona (y quienes ven todo) la verá."
              : "Con «todas las propiedades», todo el equipo la ve igual."
          }
        >
          {!agent ? <option value="">Sin corredor a cargo</option> : null}
          {/* Si quien la tiene ya no está en la lista (p. ej. pasó a invitado), igual se muestra. */}
          {agent && !(agents.data ?? []).some((a) => a.id === agent.id) ? (
            <option value={agent.id}>{agent.full_name}</option>
          ) : null}
          {(agents.data ?? []).map((a) => (
            <option key={a.id} value={a.id}>
              {a.full_name}
              {a.id === me.id ? " (tú)" : ""} · {roleLabel(a.role)}
            </option>
          ))}
        </Select>
      </div>
    </>
  );
}

function Photos({ property, canWrite }: { property: Property; canWrite: boolean }) {
  const { addImages, removeImage } = usePropertyActions();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    try {
      await addImages.mutateAsync({
        propertyId: property.id,
        files: Array.from(files),
      });
      toast.show(files.length === 1 ? "Foto agregada." : `${files.length} fotos agregadas.`);
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudieron subir las fotos."), {
        tone: "signal",
      });
    } finally {
      if (input.current) input.current.value = "";
    }
  };

  const remove = async (id: PublicId) => {
    try {
      await removeImage.mutateAsync(id);
      toast.show("Foto quitada.");
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo quitar la foto."), {
        tone: "signal",
      });
    }
  };

  return (
    <>
      <Subtitle
        aside={property.images.length ? plural(property.images.length, "1 foto", `${property.images.length} fotos`) : null}
      >
        Fotos
      </Subtitle>
      {property.images.length ? (
        <ul className="mt-3 grid grid-cols-3 gap-2">
          {property.images.map((image) => (
            <li key={image.id} className="group relative">
              <PrivateImage
                src={image.image}
                alt={`Foto de ${propertyAddress(property)}`}
                className="aspect-[4/3] w-full rounded-sm border border-linea object-cover"
              />
              {canWrite ? (
                <button
                  type="button"
                  className={cn(linkClasses, "mt-1 text-xs text-tinta-3")}
                  onClick={() => remove(image.id)}
                  disabled={removeImage.isPending}
                >
                  Quitar
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-tinta-3">Sin fotos todavía.</p>
      )}
      {canWrite ? (
        <label
          className={cn(
            linkClasses,
            "mt-3 inline-block cursor-pointer text-sm text-tinta-2",
            addImages.isPending && "opacity-60",
          )}
        >
          {addImages.isPending ? "Subiendo…" : "Agregar fotos"}
          <input
            ref={input}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            disabled={addImages.isPending}
            onChange={(e) => upload(e.target.files)}
          />
        </label>
      ) : null}
    </>
  );
}
