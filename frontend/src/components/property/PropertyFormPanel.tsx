import React, { useEffect, useMemo, useState } from "react";
import { Controller, useForm, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "react-router-dom";
import {
  Alert,
  Autocomplete,
  Button,
  Checkbox,
  LeaderRow,
  Leaders,
  LoadingBlock,
  Select,
  SidePanel,
  TextField,
  UfField,
  cn,
  linkClasses,
  useToast,
} from "../ui";
import { useLandlords, usePropertyTypes, useRegions, useTowns } from "../../hooks/useCoreData";
import { useUf } from "../../hooks/useDashboard";
import { useMe } from "../../hooks/useMe";
import { useProperty, usePropertyActions, type PropertyPayload } from "../../hooks/useProperties";
import { useAgents } from "../../hooks/useUsers";
import { apiErrorMessage } from "../../utils/apiErrors";
import { roleLabel } from "../../utils/roles";
import { formatMoney, formatUF } from "../../utils/formatters";
import { BUILDING_EXTRAS, PROPERTY_EXTRAS, formatPercent, formatUfValue, propertyAddress } from "../../utils/property";
import { parsePropertyValue, propertySchema, type PropertyFormData } from "../../utils/schemas";
import type { Person, Property, PublicId } from "../../types/api";

const STEPS = ["Dirección y tipo", "Características", "Propietario", "Revisión"];
const STEP_FIELDS: FieldPath<PropertyFormData>[][] = [
  ["townId", "streetName", "num1", "propertyTypeId", "size", "valueText"],
  ["roomQty", "bathQty", "floor", "parkingQty", "storageQty"],
  ["landlordId", "managementFee"],
  [],
];

/** Catálogo de Nua (región, comuna): id numérico. */
interface Named {
  id: number;
  name: string;
}

const EMPTY: PropertyFormData = {
  regionId: null,
  townId: null,
  streetName: "",
  num1: "",
  num2: "",
  propertyTypeId: null,
  rolSii: "",
  currency: "UF",
  valueText: "",
  size: null,
  roomQty: null,
  bathQty: null,
  floor: null,
  parkingQty: null,
  storageQty: null,
  extras: {},
  landlordId: null,
  managementFee: null,
};

/** Valores del formulario a partir de una propiedad (para editarla). */
export function propertyToForm(p: Property): PropertyFormData {
  const extras: Record<string, boolean> = {};
  [...PROPERTY_EXTRAS, ...BUILDING_EXTRAS].forEach(({ field }) => (extras[field] = Boolean(p[field])));
  const isUf = p.is_uf && p.price_uf != null;
  return {
    regionId: p.town_detail?.region ?? null,
    townId: p.town,
    streetName: p.street_name,
    num1: p.num1,
    num2: p.num2 ?? "",
    propertyTypeId: p.property_type,
    rolSii: p.rol_sii ?? "",
    currency: isUf ? "UF" : "CLP",
    valueText: isUf ? formatUF(p.price_uf) : p.price_clp ? formatMoney(p.price_clp) : "",
    size: p.size,
    roomQty: p.room_qty,
    bathQty: p.bath_qty,
    floor: p.floor,
    parkingQty: p.parking_qty,
    storageQty: p.storage_qty,
    extras,
    landlordId: p.landlord,
    managementFee: p.management_fee_percent == null ? null : Number(p.management_fee_percent),
  };
}

/**
 * Datos para la API. El valor ingresado es el principal (is_uf) y el otro se calcula con la UF
 * de hoy, como hacía el formulario anterior; al editar, el valor solo se envía si cambió.
 */
export function formToPayload(
  form: PropertyFormData,
  uf: number | null | undefined,
  initial?: PropertyFormData,
): PropertyPayload {
  const payload: PropertyPayload = {
    town: form.townId!,
    street_name: form.streetName.trim(),
    num1: form.num1.trim(),
    num2: form.num2.trim() || null,
    property_type: form.propertyTypeId!,
    rol_sii: form.rolSii.trim() || null,
    size: form.size!,
    room_qty: form.roomQty,
    bath_qty: form.bathQty,
    floor: form.floor,
    parking_qty: form.parkingQty,
    storage_qty: form.storageQty,
    landlord: form.landlordId!,
    management_fee_percent: form.managementFee ? form.managementFee.toFixed(2) : null,
  };
  [...PROPERTY_EXTRAS, ...BUILDING_EXTRAS].forEach(({ field }) => (payload[field] = Boolean(form.extras[field])));
  const valueChanged = !initial || initial.currency !== form.currency || initial.valueText !== form.valueText;
  if (valueChanged) {
    const value = parsePropertyValue(form.valueText, form.currency);
    if (form.currency === "UF") {
      payload.is_uf = true;
      payload.price_uf = value.toFixed(2);
      payload.price_clp = uf ? Math.round(value * uf) : null;
    } else {
      payload.is_uf = false;
      payload.price_clp = value;
      payload.price_uf = uf ? (value / uf).toFixed(2) : null;
    }
  }
  return payload;
}

interface PropertyFormPanelProps {
  open: boolean;
  /** Con un id, edita esa propiedad; sin id, crea una nueva. */
  propertyId?: PublicId | null;
  onClose: () => void;
  /** Con el id de la propiedad creada o editada, para abrir su ficha. */
  onSaved: (id: PublicId) => void;
}

/** Nueva propiedad o edición en el panel lateral, en cuatro pasos (anexos/mockup/libro/propiedades.html). */
export function PropertyFormPanel({ open, propertyId = null, onClose, onSaved }: PropertyFormPanelProps) {
  const editing = propertyId != null;
  const existing = useProperty(open && editing ? propertyId : null);
  const initial = useMemo(() => (existing.data ? propertyToForm(existing.data) : undefined), [existing.data]);

  if (open && editing && !initial) {
    return (
      <SidePanel open onClose={onClose} width="wide" label="Propiedad" title="Editar propiedad">
        {existing.isError ? (
          <Alert severity="error" className="mt-6">
            No se pudo cargar la propiedad.
          </Alert>
        ) : (
          <LoadingBlock />
        )}
      </SidePanel>
    );
  }
  if (!open) return null;
  return (
    <PropertyForm
      key={propertyId ?? "nueva"}
      propertyId={propertyId}
      title={editing && existing.data ? `Editar ${propertyAddress(existing.data)}` : "Nueva propiedad"}
      initial={initial}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function PropertyForm({
  propertyId,
  title,
  initial,
  onClose,
  onSaved,
}: {
  propertyId: PublicId | null;
  title: string;
  initial?: PropertyFormData;
  onClose: () => void;
  onSaved: (id: PublicId) => void;
}) {
  const editing = propertyId != null;
  const { create, update } = usePropertyActions();
  const toast = useToast();
  const uf = useUf();
  const regions = useRegions();
  const types = usePropertyTypes();
  const landlords = useLandlords();
  const [step, setStep] = useState(0);
  const [serverError, setServerError] = useState<string | null>(null);
  const saving = create.isPending || update.isPending;

  // Corredor a cargo (persona jurídica, solo al crear; después se reasigna desde la ficha). Quien no
  // reasigna la deja a su cargo: el backend usa a quien la crea.
  const me = useMe().data;
  const withAgent = !editing && me?.organization?.kind === "legal";
  const canAssign = withAgent && Boolean(me?.permissions.assign_agents);
  const agents = useAgents({ enabled: canAssign });
  const [agentId, setAgentId] = useState("");
  const agentValue = agentId || (me && (agents.data ?? []).some((a) => a.id === me.id) ? me.id : "");
  const agentName = canAssign ? ((agents.data ?? []).find((a) => a.id === agentValue)?.full_name ?? "—") : "Tú";

  const { control, handleSubmit, watch, setValue, trigger, formState } = useForm<PropertyFormData>({
    resolver: zodResolver(propertySchema),
    // Los pasos validan con trigger(); después, cada campo se revalida al cambiar y su error se va.
    mode: "onChange",
    defaultValues: initial ?? EMPTY,
  });
  const values = watch();
  const towns = useTowns(values.regionId);
  const errors = formState.errors;
  const regionList = useMemo(() => (regions.data ?? []) as Named[], [regions.data]);
  const townList = (towns.data ?? []) as Named[];
  const typeList = (types.data ?? []) as { id: PublicId; name: string }[];
  const landlordList = (landlords.data ?? []) as Person[];

  // Al crear, la región parte en la Metropolitana.
  useEffect(() => {
    if (!initial && values.regionId == null && regionList.length) {
      const rm = regionList.find((r) => /metropolitana/i.test(r.name));
      if (rm) setValue("regionId", rm.id);
    }
  }, [initial, regionList, values.regionId, setValue]);

  const goTo = async (target: number) => {
    // Hacia adelante se validan los pasos que se dejan atrás.
    for (let s = step; s < target; s++) {
      if (!(await trigger(STEP_FIELDS[s]))) {
        setStep(s);
        return;
      }
    }
    setStep(target);
  };

  const save = handleSubmit(
    async (form) => {
      setServerError(null);
      try {
        const payload = formToPayload(form, uf.data?.value, initial);
        if (canAssign && agentValue) payload.agent = agentValue;
        const saved = editing ? await update.mutateAsync({ id: propertyId!, data: payload }) : await create.mutateAsync(payload);
        toast.show(editing ? "Cambios guardados." : `Propiedad creada: ${form.streetName.trim()} ${form.num1.trim()}.`);
        onSaved(saved.id);
      } catch (error) {
        setServerError(apiErrorMessage(error, "No se pudo guardar la propiedad. Revisa los datos e intenta de nuevo."));
      }
    },
    // Si algo falla, se vuelve al primer paso con errores.
    (formErrors) => {
      const first = STEP_FIELDS.findIndex((fields) => fields.some((f) => f in formErrors));
      if (first >= 0) setStep(first);
    },
  );

  const last = step === STEPS.length - 1;
  const typeName = typeList.find((t) => t.id === values.propertyTypeId)?.name;
  const townName = townList.find((t) => t.id === values.townId)?.name;
  const landlord = landlordList.find((l) => l.id === values.landlordId);
  const marked = (list: readonly { field: string; label: string }[]) =>
    list
      .filter((e) => values.extras[e.field])
      .map((e) => e.label)
      .join(" · ") || "—";
  const parsedValue = parsePropertyValue(values.valueText, values.currency);
  const ufToday = uf.data?.value;

  const footer = (
    <>
      {last ? (
        <Button onClick={save} loading={saving}>
          {editing ? "Guardar cambios" : "Crear propiedad"}
        </Button>
      ) : (
        <Button onClick={() => goTo(step + 1)}>Siguiente</Button>
      )}
      {step > 0 ? (
        <Button variant="outline" color="neutral" onClick={() => setStep(step - 1)} disabled={saving}>
          Atrás
        </Button>
      ) : null}
      <button
        type="button"
        className={cn(linkClasses, "tactil ml-auto text-sm text-tinta-2")}
        onClick={onClose}
        disabled={saving}
      >
        Cancelar
      </button>
    </>
  );

  return (
    <SidePanel open onClose={onClose} width="wide" disableDismiss={saving} label="Propiedad" title={title} footer={footer}>
      <ol className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Pasos">
        {STEPS.map((name, i) => (
          <li key={name}>
            <button
              type="button"
              onClick={() => goTo(i)}
              aria-current={i === step ? "step" : undefined}
              className={cn(
                "tactil decoration-1 underline-offset-[6px]",
                i === step ? "text-tinta underline decoration-acento-vivo" : i < step ? "text-tinta-2" : "text-tinta-3",
              )}
            >
              <span className="cifra">{i + 1}</span> {name}
            </button>
          </li>
        ))}
      </ol>

      <form id="form-propiedad" className="mt-8" noValidate onSubmit={(e) => e.preventDefault()}>
        {serverError ? (
          <Alert severity="error" className="mb-5">
            {serverError}
          </Alert>
        ) : null}

        {step === 0 ? (
          // En un teléfono el panel ocupa la pantalla: las filas se apilan bajo `sm` para que la calle,
          // las listas y el valor no queden de 30 px (auditoría de diseño adaptable, 2026-11-11).
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                control={control}
                name="regionId"
                render={({ field }) => (
                  <Select
                    label="Región"
                    value={field.value ?? ""}
                    onChange={(e) => {
                      field.onChange(e.target.value ? Number(e.target.value) : null);
                      setValue("townId", null);
                    }}
                  >
                    <option value="">Elige una región</option>
                    {regionList.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </Select>
                )}
              />
              <Controller
                control={control}
                name="townId"
                render={({ field }) => (
                  <Select
                    label="Comuna"
                    value={field.value ?? ""}
                    onChange={(e) => field.onChange(e.target.value ? Number(e.target.value) : null)}
                    error={Boolean(errors.townId)}
                    helperText={errors.townId?.message}
                    disabled={!values.regionId}
                  >
                    <option value="">Elige una comuna</option>
                    {[...townList]
                      .sort((a, b) => a.name.localeCompare(b.name, "es"))
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                  </Select>
                )}
              />
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-[1fr_6rem_7rem]">
              <Controller
                control={control}
                name="streetName"
                render={({ field }) => (
                  <TextField
                    label="Calle"
                    placeholder="Av. Matta"
                    containerClassName="col-span-2 sm:col-span-1"
                    {...field}
                    error={Boolean(errors.streetName)}
                    helperText={errors.streetName?.message}
                  />
                )}
              />
              <Controller
                control={control}
                name="num1"
                render={({ field }) => (
                  <TextField
                    label="Número"
                    placeholder="820"
                    className="cifra"
                    {...field}
                    error={Boolean(errors.num1)}
                    helperText={errors.num1?.message}
                  />
                )}
              />
              <Controller
                control={control}
                name="num2"
                render={({ field }) => <TextField label="Depto / Of." placeholder="1103" className="cifra" {...field} />}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                control={control}
                name="propertyTypeId"
                render={({ field }) => (
                  <Select
                    label="Tipo de propiedad"
                    value={field.value ?? ""}
                    onChange={(e) => field.onChange(e.target.value || null)}
                    error={Boolean(errors.propertyTypeId)}
                    helperText={errors.propertyTypeId?.message}
                  >
                    <option value="">Elige un tipo</option>
                    {typeList.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                )}
              />
              <Controller
                control={control}
                name="rolSii"
                render={({ field }) => <TextField label="Rol SII" placeholder="0498-207" className="cifra" {...field} />}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <div className="flex gap-2">
                  <Controller
                    control={control}
                    name="currency"
                    render={({ field }) => (
                      <Select
                        label="Moneda"
                        containerClassName="!w-24 shrink-0"
                        value={field.value}
                        onChange={(e) => {
                          field.onChange(e.target.value);
                          setValue("valueText", "");
                        }}
                      >
                        <option value="UF">UF</option>
                        <option value="CLP">CLP</option>
                      </Select>
                    )}
                  />
                  <Controller
                    control={control}
                    name="valueText"
                    render={({ field }) => (
                      <TextField
                        label="Valor de la propiedad"
                        inputMode="decimal"
                        placeholder={values.currency === "UF" ? "2.150" : "$90.000.000"}
                        className="cifra"
                        containerClassName="flex-1"
                        {...field}
                        onBlur={() => {
                          field.onBlur();
                          const n = parsePropertyValue(field.value, values.currency);
                          if (n) field.onChange(values.currency === "UF" ? formatUF(String(n)) : formatMoney(n));
                        }}
                        error={Boolean(errors.valueText)}
                        helperText={
                          errors.valueText?.message ??
                          (parsedValue && ufToday
                            ? values.currency === "UF"
                              ? `${formatMoney(Math.round(parsedValue * ufToday))} con la UF de hoy`
                              : `${formatUfValue(parsedValue / ufToday)} con la UF de hoy`
                            : undefined)
                        }
                      />
                    )}
                  />
                </div>
              </div>
              <Controller
                control={control}
                name="size"
                render={({ field }) => (
                  <NumberField
                    label="Superficie (m²)"
                    value={field.value}
                    onChange={field.onChange}
                    error={errors.size?.message}
                    min={1}
                  />
                )}
              />
            </div>
            <p className="text-xs text-tinta-3">
              El rol SII no puede repetirse. Si ingresas el valor en UF, se guarda también en pesos con la UF del día.
            </p>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-6">
            <div className="grid grid-cols-3 gap-4 sm:grid-cols-5">
              {(
                [
                  ["roomQty", "Dormitorios"],
                  ["bathQty", "Baños"],
                  ["floor", "Piso"],
                  ["parkingQty", "Estac."],
                  ["storageQty", "Bodegas"],
                ] as const
              ).map(([name, label]) => (
                <Controller
                  key={name}
                  control={control}
                  name={name}
                  render={({ field }) => (
                    <NumberField
                      label={label}
                      value={field.value}
                      onChange={field.onChange}
                      error={errors[name]?.message}
                      min={name === "floor" ? undefined : 0}
                    />
                  )}
                />
              ))}
            </div>
            <ExtrasFieldset
              legend="La propiedad tiene"
              extras={PROPERTY_EXTRAS}
              values={values.extras}
              onChange={(f, v) => setValue(`extras.${f}`, v)}
            />
            <ExtrasFieldset
              legend="El edificio o condominio tiene"
              extras={BUILDING_EXTRAS}
              values={values.extras}
              onChange={(f, v) => setValue(`extras.${f}`, v)}
            />
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-5">
            <Controller
              control={control}
              name="landlordId"
              render={({ field }) => (
                <Autocomplete<Person>
                  label="Propietario"
                  options={[...landlordList].sort((a, b) => a.surname.localeCompare(b.surname, "es"))}
                  loading={landlords.isLoading}
                  value={landlordList.find((l) => l.id === field.value) ?? null}
                  getOptionLabel={(l) => `${l.surname}, ${l.name} · ${l.rut}`}
                  getOptionKey={(l) => l.id}
                  isOptionEqualToValue={(a, b) => a.id === b.id}
                  noOptionsText="No hay propietarios."
                  onChange={(l) => field.onChange(l?.id ?? null)}
                  error={Boolean(errors.landlordId)}
                  helperText={errors.landlordId?.message}
                />
              )}
            />
            <p className="text-sm text-tinta-2">
              ¿No está en la lista?{" "}
              <Link to="/dashboard/personas?tipo=propietarios&nuevo=propietario" className={linkClasses}>
                Crear propietario
              </Link>
            </p>
            <Controller
              control={control}
              name="managementFee"
              render={({ field }) => (
                <UfField
                  label="Comisión de administración (%)"
                  placeholder="8"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  error={Boolean(errors.managementFee)}
                  helperText={
                    errors.managementFee?.message ?? "Porcentaje del arriendo, con IVA. Se descuenta en las liquidaciones; vacío, no se cobra."
                  }
                />
              )}
            />
            {canAssign ? (
              <Select
                label="Corredor a cargo"
                value={agentValue}
                onChange={(e) => setAgentId(e.target.value)}
                placeholder={agents.isLoading ? "Cargando el equipo…" : "Elige a alguien del equipo"}
                helperText={
                  me?.organization?.property_access === "assigned"
                    ? "La corredora usa «solo las propias»: solo esta persona (y quienes ven todo) la verá."
                    : "Se puede reasignar después desde la ficha."
                }
              >
                {(agents.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.full_name}
                    {a.id === me?.id ? " (tú)" : ""} · {roleLabel(a.role)}
                  </option>
                ))}
              </Select>
            ) : withAgent ? (
              <p className="border-l-2 border-linea pl-3 text-sm text-tinta-2">
                Quedará a tu cargo. Un administrador o supervisor puede reasignarla.
              </p>
            ) : null}
          </div>
        ) : null}

        {step === 3 ? (
          <>
            <Leaders>
              <LeaderRow label="Dirección">
                {values.streetName} {values.num1}
                {values.num2 ? `, ${values.num2}` : ""}
              </LeaderRow>
              <LeaderRow label="Comuna">{townName ?? "—"}</LeaderRow>
              <LeaderRow label="Tipo">{typeName ?? "—"}</LeaderRow>
              <LeaderRow label="Rol SII" mono>
                {values.rolSii || "—"}
              </LeaderRow>
              <LeaderRow label="Valor" mono>
                {parsedValue ? (values.currency === "UF" ? formatUfValue(parsedValue) : formatMoney(parsedValue)) : "—"}
              </LeaderRow>
              <LeaderRow label="Superficie">
                <span className="cifra">{values.size ?? "—"}</span> m²
              </LeaderRow>
              <LeaderRow label="Distribución">
                {values.roomQty ?? 0} dorm. · {values.bathQty ?? 0} baños · {values.parkingQty ?? 0} estac. ·{" "}
                {values.storageQty ?? 0} bodegas
              </LeaderRow>
              <LeaderRow label="Tiene">{marked(PROPERTY_EXTRAS)}</LeaderRow>
              <LeaderRow label="Edificio">{marked(BUILDING_EXTRAS)}</LeaderRow>
              <LeaderRow label="Propietario">{landlord ? `${landlord.name} ${landlord.surname}` : "—"}</LeaderRow>
              <LeaderRow label="Comisión de administración">{formatPercent(values.managementFee) ?? "sin comisión"}</LeaderRow>
              {withAgent ? <LeaderRow label="Corredor a cargo">{agentName}</LeaderRow> : null}
            </Leaders>
            <p className="mt-6 text-xs text-tinta-3">
              {editing
                ? "Los cambios no afectan los contratos ya firmados."
                : "La propiedad queda disponible para arrendar apenas se crea. Las fotos se agregan desde su ficha."}
            </p>
          </>
        ) : null}
      </form>
    </SidePanel>
  );
}

function NumberField({
  label,
  value,
  onChange,
  error,
  min,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  error?: string;
  min?: number;
}) {
  return (
    <TextField
      label={label}
      type="number"
      className="cifra"
      min={min}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
      error={Boolean(error)}
      helperText={error}
    />
  );
}

function ExtrasFieldset({
  legend,
  extras,
  values,
  onChange,
}: {
  legend: string;
  extras: readonly { field: string; label: string }[];
  values: Record<string, boolean>;
  onChange: (field: string, value: boolean) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-3 text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
        {extras.map((e) => (
          <Checkbox
            key={e.field}
            label={e.label}
            checked={Boolean(values[e.field])}
            onChange={(ev) => onChange(e.field, ev.target.checked)}
          />
        ))}
      </div>
    </fieldset>
  );
}
