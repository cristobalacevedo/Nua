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
  SidePanel,
  buttonClasses,
  cn,
  linkClasses,
  useToast,
} from "../ui";
import { useUf } from "../../hooks/useDashboard";
import { useRegions } from "../../hooks/useCoreData";
import { useProperty, usePropertyActions, usePropertyHistory } from "../../hooks/useProperties";
import { apiErrorMessage } from "../../utils/apiErrors";
import { daysAgoLabel, formatDayMonth, formatLongDate, formatMediumDate } from "../../utils/dates";
import { RENTAL_STATUS_LABEL } from "../../utils/installments";
import { BUILDING_EXTRAS, PROPERTY_EXTRAS, formatUfValue, propertyAddress, propertyValue } from "../../utils/property";
import { plural } from "../../utils/text";
import type { ExpenseCategory, Property } from "../../types/api";

const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  Mantenimiento: "Mantenimiento",
  Reparación: "Reparación",
  Impuestos: "Contribuciones",
  Seguros: "Seguros",
  Otros: "Otros",
};

export const personLink = (kind: "propietarios" | "arrendatarios", id: number) =>
  `/dashboard/personas?tipo=${kind}&persona=${id}`;

interface PropertySheetProps {
  /** Propiedad a mostrar; con null el panel está cerrado. */
  propertyId: number | null;
  onClose: () => void;
  onEdit: (id: number) => void;
  /** "Hoy" en la zona del usuario. */
  today: string;
}

/**
 * Ficha de una propiedad (anexos/mockup/libro/fichas.js): estado, características, valor en UF y en
 * pesos con la UF de hoy, propietario, contratos, gastos y fotos. Solo se elimina si nunca tuvo
 * contratos (la API lo impide con PROTECT); si no, se explica por qué.
 */
export function PropertySheet({ propertyId, onClose, onEdit, today }: PropertySheetProps) {
  const property = useProperty(propertyId);
  const actions = usePropertyActions();
  const toast = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const data = property.data;

  useEffect(() => setConfirmDelete(false), [propertyId]);

  const remove = async () => {
    if (!data) return;
    try {
      await actions.remove.mutateAsync(data.id);
      toast.show("Propiedad eliminada.");
      onClose();
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo eliminar la propiedad."), { tone: "signal" });
      setConfirmDelete(false);
    }
  };

  let footer: React.ReactNode = null;
  if (data && confirmDelete) {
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
  } else if (data) {
    const blocked = data.rentals_count > 0;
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
        <Button variant="outline" color="danger" className="ml-auto" disabled={blocked} onClick={() => setConfirmDelete(true)}>
          Eliminar
        </Button>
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
      disableDismiss={actions.remove.isPending}
      label="Ficha de la propiedad"
      title={data ? propertyAddress(data) : property.isError ? "Propiedad" : "Cargando…"}
      subtitle={data ? <RegionLine property={data} /> : null}
      footer={footer}
    >
      {property.isLoading ? (
        <LoadingBlock />
      ) : property.isError || !data ? (
        <Alert severity="error">No se pudo cargar la propiedad. Intenta de nuevo en unos segundos.</Alert>
      ) : (
        <PropertyDetails property={data} today={today} />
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

function PropertyDetails({ property, today }: { property: Property; today: string }) {
  const uf = useUf();
  const { rentals, expenses } = usePropertyHistory(property.id);
  const value = propertyValue(property, uf.data?.value);
  const extras = PROPERTY_EXTRAS.filter((e) => property[e.field]).map((e) => e.label);
  const building = BUILDING_EXTRAS.filter((e) => property[e.field]).map((e) => e.label);
  const current = property.current_rental;
  const expenseTotal = (expenses.data ?? []).reduce((total, e) => total + e.amount, 0);

  let note: React.ReactNode;
  if (current) {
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
        <LeaderRow label="Valor" mono>
          {value.uf != null ? formatUfValue(value.uf) : "—"}
        </LeaderRow>
        <LeaderRow
          label={property.price_uf && Number(property.price_uf) > 0 ? "En pesos, a la UF de hoy" : "En pesos"}
          valueClassName="text-tinta-3"
        >
          {value.clp != null ? <Money amount={value.clp} /> : "—"}
        </LeaderRow>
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
      </p>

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
              <Money amount={r.price_clp} />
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
                  {formatMediumDate(e.date)} · {CATEGORY_LABEL[e.category] ?? e.category}
                </span>
              </span>
              <Money amount={e.amount} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-tinta-3">Sin gastos registrados.</p>
      )}

      <Photos property={property} />
    </div>
  );
}

function Photos({ property }: { property: Property }) {
  const { addImages, removeImage } = usePropertyActions();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    try {
      await addImages.mutateAsync({ propertyId: property.id, files: Array.from(files) });
      toast.show(files.length === 1 ? "Foto agregada." : `${files.length} fotos agregadas.`);
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudieron subir las fotos."), { tone: "signal" });
    } finally {
      if (input.current) input.current.value = "";
    }
  };

  const remove = async (id: number) => {
    try {
      await removeImage.mutateAsync(id);
      toast.show("Foto quitada.");
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo quitar la foto."), { tone: "signal" });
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
              <img
                src={image.image}
                alt={`Foto de ${propertyAddress(property)}`}
                className="aspect-[4/3] w-full rounded-sm border border-linea object-cover"
              />
              <button
                type="button"
                className={cn(linkClasses, "mt-1 text-xs text-tinta-3")}
                onClick={() => remove(image.id)}
                disabled={removeImage.isPending}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-tinta-3">Sin fotos todavía.</p>
      )}
      <label
        className={cn(linkClasses, "mt-3 inline-block cursor-pointer text-sm text-tinta-2", addImages.isPending && "opacity-60")}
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
    </>
  );
}
