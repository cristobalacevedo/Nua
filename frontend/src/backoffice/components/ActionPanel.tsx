import React, { useState } from "react";
import { Alert, Button, DateField, Select, SidePanel, TextField } from "../../components/ui";
import { apiErrorMessage, apiFieldErrors } from "../../utils/apiErrors";

export interface ActionField {
  name: string;
  label: React.ReactNode;
  type?: "text" | "date" | "number" | "select";
  options?: { value: string; label: string }[];
  required?: boolean;
  placeholder?: string;
  help?: string;
  /** Valor inicial (p. ej. el límite vigente). */
  defaultValue?: string;
}

/**
 * Confirmación de una acción de la consola (plan, 4.12): pide el motivo (siempre queda en la auditoría),
 * la verificación de identidad cuando la acción la exige, los campos propios de la acción y, para cancelar,
 * escribir el nombre de la corredora.
 */
export function ActionPanel({
  title,
  description,
  confirmLabel,
  danger = false,
  fields = [],
  needsVerification = false,
  confirmName,
  onSubmit,
  onClose,
}: {
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  danger?: boolean;
  fields?: ActionField[];
  needsVerification?: boolean;
  /** Si viene, hay que escribir este nombre para confirmar (cancelar una suscripción). */
  confirmName?: string;
  onSubmit: (values: Record<string, string>) => Promise<unknown>;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.filter((f) => f.defaultValue != null).map((f) => [f.name, f.defaultValue as string])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (name: string, value: string) => setValues((current) => ({ ...current, [name]: value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const missing: Record<string, string> = {};
    fields.forEach((f) => {
      if (f.required && !(values[f.name] ?? "").trim()) missing[f.name] = "Falta este dato.";
    });
    if (!(values.reason ?? "").trim()) missing.reason = "Indica el motivo: queda en la auditoría.";
    if (needsVerification && !(values.verification ?? "").trim())
      missing.verification = "Indica cómo verificaste la identidad de la persona.";
    if (confirmName && (values.confirmation ?? "").trim().toLocaleLowerCase("es") !== confirmName.trim().toLocaleLowerCase("es"))
      missing.confirmation = `Escribe «${confirmName}» para confirmar.`;
    setErrors(missing);
    setGeneral(null);
    if (Object.keys(missing).length) return;
    setSaving(true);
    try {
      await onSubmit(values);
    } catch (error) {
      const fieldErrors = apiFieldErrors(error);
      if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
      setGeneral(apiErrorMessage(error, "No se pudo completar la acción. Intenta de nuevo."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SidePanel
      open
      onClose={onClose}
      disableDismiss={saving}
      label="Acción"
      title={title}
      footer={
        <>
          <Button type="submit" form="form-accion" color={danger ? "danger" : "primary"} loading={saving}>
            {confirmLabel}
          </Button>
          <Button variant="outline" color="neutral" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
        </>
      }
    >
      <div className="mt-6 text-sm text-tinta-2">{description}</div>
      <form id="form-accion" className="mt-8 space-y-5" noValidate onSubmit={submit}>
        {general ? <Alert severity="error">{general}</Alert> : null}
        {fields.map((field) =>
          field.type === "select" ? (
            <Select
              key={field.name}
              label={field.label}
              placeholder="Elige una opción"
              value={values[field.name] ?? ""}
              onChange={(e) => set(field.name, e.target.value)}
              error={Boolean(errors[field.name])}
              helperText={errors[field.name] ?? field.help}
            >
              {field.options?.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          ) : field.type === "date" ? (
            <DateField
              key={field.name}
              label={field.label}
              value={values[field.name] ?? ""}
              onChange={(iso) => set(field.name, iso)}
              error={Boolean(errors[field.name])}
              helperText={errors[field.name] ?? field.help}
            />
          ) : (
            <TextField
              key={field.name}
              label={field.label}
              type={field.type ?? "text"}
              placeholder={field.placeholder}
              value={values[field.name] ?? ""}
              onChange={(e) => set(field.name, e.target.value)}
              error={Boolean(errors[field.name])}
              helperText={errors[field.name] ?? field.help}
            />
          ),
        )}
        <TextField
          label="Motivo"
          multiline
          rows={2}
          value={values.reason ?? ""}
          onChange={(e) => set("reason", e.target.value)}
          error={Boolean(errors.reason)}
          helperText={errors.reason ?? "Queda en la auditoría con tu nombre."}
        />
        {needsVerification ? (
          <TextField
            label="Cómo verificaste la identidad"
            placeholder="Por ejemplo: escribió desde el correo registrado y confirmó su RUT y el domicilio"
            value={values.verification ?? ""}
            onChange={(e) => set("verification", e.target.value)}
            error={Boolean(errors.verification)}
            helperText={errors.verification ?? "Obligatorio: el enlace o el cambio da acceso a una cuenta."}
          />
        ) : null}
        {confirmName ? (
          <TextField
            label={
              <>
                Escribe <span className="text-tinta">{confirmName}</span> para confirmar
              </>
            }
            value={values.confirmation ?? ""}
            onChange={(e) => set("confirmation", e.target.value)}
            error={Boolean(errors.confirmation)}
            helperText={errors.confirmation}
          />
        ) : null}
      </form>
    </SidePanel>
  );
}
