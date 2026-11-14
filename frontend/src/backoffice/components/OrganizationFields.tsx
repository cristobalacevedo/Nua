import React from "react";
import { RutField, Select, TextField } from "../../components/ui";
import { validateRUT } from "../../utils/RUTValidator";
import type { OrganizationKind } from "../../types/api";
import { useRegions } from "../hooks";
import type { OrganizationDetail } from "../types";

export const ORGANIZATION_FIELDS = [
  "rut",
  "display_name",
  "first_names",
  "last_names",
  "legal_name",
  "business_activity",
  "legal_representative_name",
  "legal_representative_rut",
  "street",
  "street_number",
  "unit",
  "region",
  "town",
  "phone",
  "email",
  "billing_email",
] as const;
export type OrganizationField = (typeof ORGANIZATION_FIELDS)[number];
export type OrganizationValues = Record<OrganizationField, string>;

export const emptyOrganization = (): OrganizationValues =>
  Object.fromEntries(ORGANIZATION_FIELDS.map((f) => [f, ""])) as OrganizationValues;

export function organizationValues(org: OrganizationDetail, regionId?: number): OrganizationValues {
  const values = emptyOrganization();
  ORGANIZATION_FIELDS.forEach((field) => {
    const value = (org as unknown as Record<string, unknown>)[field];
    if (value != null) values[field] = String(value);
  });
  values.region = regionId ? String(regionId) : "";
  values.town = String(org.town);
  return values;
}

const LEGAL_ONLY: OrganizationField[] = ["legal_name", "legal_representative_name", "legal_representative_rut"];
const NATURAL_ONLY: OrganizationField[] = ["first_names", "last_names"];

/** Lo que se envía a la API: sin la región (solo sirve para elegir la comuna) ni los campos del otro tipo. */
export function organizationPayload(kind: OrganizationKind, values: OrganizationValues, only?: Set<OrganizationField>) {
  const skip = new Set<OrganizationField>(["region", ...(kind === "natural" ? LEGAL_ONLY : NATURAL_ONLY)]);
  const payload: Record<string, unknown> = {};
  ORGANIZATION_FIELDS.forEach((field) => {
    if (skip.has(field) || (only && !only.has(field))) return;
    payload[field] = field === "town" ? Number(values.town) || null : values[field].trim();
  });
  return payload;
}

/** Las mismas reglas que el backend (validate_organization_fields), para avisar antes de enviar. */
export function validateOrganization(kind: OrganizationKind, values: OrganizationValues): Partial<Record<OrganizationField, string>> {
  const errors: Partial<Record<OrganizationField, string>> = {};
  const required: Partial<Record<OrganizationField, string>> = {
    rut: "Falta el RUT.",
    street: "Falta la calle.",
    street_number: "Falta el número.",
    town: "Elige la comuna.",
    ...(kind === "natural"
      ? { first_names: "Faltan los nombres.", last_names: "Faltan los apellidos." }
      : {
          legal_name: "Falta la razón social.",
          business_activity: "Falta el giro.",
          legal_representative_name: "Falta el representante legal.",
          legal_representative_rut: "Falta el RUT del representante.",
        }),
  };
  (Object.keys(required) as OrganizationField[]).forEach((field) => {
    if (!values[field].trim()) errors[field] = required[field];
  });
  if (values.rut && !validateRUT(values.rut)) errors.rut = "El dígito verificador no corresponde.";
  if (kind === "legal" && values.legal_representative_rut && !validateRUT(values.legal_representative_rut))
    errors.legal_representative_rut = "El dígito verificador no corresponde.";
  return errors;
}

/**
 * Datos de la corredora según su tipo (mockup, alta y edición): identidad, domicilio y contacto.
 */
export function OrganizationFields({
  kind,
  values,
  errors,
  onChange,
}: {
  kind: OrganizationKind;
  values: OrganizationValues;
  errors: Partial<Record<string, string>>;
  onChange: (field: OrganizationField, value: string) => void;
}): React.ReactElement {
  const regions = useRegions();
  const region = regions.data?.find((r) => String(r.id) === values.region);
  const text = (field: OrganizationField, label: React.ReactNode, props: Partial<React.ComponentProps<typeof TextField>> = {}) => (
    <TextField
      label={label}
      value={values[field]}
      onChange={(e) => onChange(field, e.target.value)}
      error={Boolean(errors[field])}
      helperText={errors[field] ?? props.helperText}
      {...props}
    />
  );
  const row = "grid gap-4 sm:grid-cols-2";
  return (
    <div className="space-y-8">
      <fieldset className="space-y-5">
        <legend className="text-sm text-tinta-3">Identidad</legend>
        {kind === "natural" ? (
          <div className={row}>
            {text("first_names", "Nombres", { autoComplete: "off" })}
            {text("last_names", "Apellidos", { autoComplete: "off" })}
          </div>
        ) : (
          text("legal_name", "Razón social", { placeholder: "Fuentes Propiedades SpA" })
        )}
        <div className={row}>
          <RutField
            label={kind === "natural" ? "RUT de la persona" : "RUT de la empresa"}
            value={values.rut}
            onChange={(v) => onChange("rut", v)}
            error={errors.rut}
          />
          {text("display_name", "Nombre de fantasía", { helperText: "Opcional: el que se muestra en Nua." })}
        </div>
        {text("business_activity", "Giro", {
          helperText: kind === "natural" ? "Opcional: sin inicio de actividades, déjalo vacío." : undefined,
        })}
        {kind === "legal" ? (
          <div className={row}>
            {text("legal_representative_name", "Representante legal")}
            <RutField
              label="RUT del representante"
              value={values.legal_representative_rut}
              onChange={(v) => onChange("legal_representative_rut", v)}
              error={errors.legal_representative_rut}
            />
          </div>
        ) : null}
      </fieldset>

      <fieldset className="space-y-5">
        <legend className="text-sm text-tinta-3">Domicilio</legend>
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem_8rem]">
          {text("street", "Calle")}
          {text("street_number", "Número")}
          {text("unit", "Oficina", { helperText: "Opcional." })}
        </div>
        <div className={row}>
          <Select
            label="Región"
            placeholder={regions.isLoading ? "Cargando…" : "Elige la región"}
            value={values.region}
            onChange={(e) => {
              onChange("region", e.target.value);
              onChange("town", "");
            }}
          >
            {(regions.data ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
          <Select
            label="Comuna"
            placeholder={region ? "Elige la comuna" : "Primero la región"}
            disabled={!region}
            value={values.town}
            onChange={(e) => onChange("town", e.target.value)}
            error={Boolean(errors.town)}
            helperText={errors.town}
          >
            {(region?.towns ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>
      </fieldset>

      <fieldset className="space-y-5">
        <legend className="text-sm text-tinta-3">Contacto</legend>
        <div className={row}>
          {text("phone", "Teléfono", { type: "tel", helperText: "Opcional." })}
          {text("email", "Correo de contacto", { type: "email", helperText: "Opcional." })}
        </div>
        {text("billing_email", "Correo de facturación", { type: "email", helperText: "Opcional: si es otro que el de contacto." })}
      </fieldset>
    </div>
  );
}
