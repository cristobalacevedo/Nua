import React, { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, Button, LoadingBlock, RutField, Select, SidePanel, TextField, useToast } from "../ui";
import { useBankAccountTypes, useBanks } from "../../hooks/useCoreData";
import { usePerson, usePersonActions, type PersonKind } from "../../hooks/usePeople";
import { apiErrorMessage } from "../../utils/apiErrors";
import { personSchema, type PersonFormData, type PersonFormValid } from "../../utils/schemas";
import type { Person, PublicId } from "../../types/api";

const SINGULAR: Record<PersonKind, string> = { propietarios: "propietario", arrendatarios: "arrendatario" };
const TITLE: Record<PersonKind, string> = { propietarios: "Propietario", arrendatarios: "Arrendatario" };

const EMPTY: PersonFormData = {
  name: "",
  surname: "",
  rut: "",
  email: "",
  phone: "",
  bankId: null,
  bankAccountTypeId: null,
  accountNum: "",
};

const personToForm = (p: Person): PersonFormData => ({
  name: p.name,
  surname: p.surname,
  rut: p.rut,
  email: p.email,
  phone: p.phone,
  bankId: p.bank,
  bankAccountTypeId: p.bank_account_type,
  accountNum: p.account_num,
});

/** Catálogo de Nua (banco, tipo de cuenta): id numérico. */
interface Named {
  id: number;
  name: string;
}

interface PersonFormPanelProps {
  open: boolean;
  kind: PersonKind;
  /** Con un id, edita a esa persona; sin id, crea una nueva. */
  personId?: PublicId | null;
  onClose: () => void;
  /** Con el id de la persona creada o editada (para abrir su ficha) y la persona que devolvió la API. */
  onSaved: (id: PublicId, person: Person) => void;
  /** Línea bajo el título, p. ej. para qué se crea la persona. */
  subtitle?: React.ReactNode;
}

/** Propietario o arrendatario en el panel lateral (anexos/mockup/libro/fichas.js, formPersona). */
export function PersonFormPanel({ open, kind, personId = null, onClose, onSaved, subtitle }: PersonFormPanelProps) {
  const editing = personId != null;
  const existing = usePerson(kind, open && editing ? personId : null);
  const initial = useMemo(() => (existing.data ? personToForm(existing.data) : undefined), [existing.data]);

  if (!open) return null;
  if (editing && !initial) {
    return (
      <SidePanel open onClose={onClose} label={TITLE[kind]} title="Editar">
        {existing.isError ? (
          <Alert severity="error" className="mt-6">
            No se pudo cargar la persona.
          </Alert>
        ) : (
          <LoadingBlock />
        )}
      </SidePanel>
    );
  }
  return (
    <PersonForm
      key={`${kind}-${personId ?? "nueva"}`}
      kind={kind}
      personId={personId}
      title={editing && existing.data ? `Editar a ${existing.data.name} ${existing.data.surname}` : `Nuevo ${SINGULAR[kind]}`}
      subtitle={subtitle}
      initial={initial}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

function PersonForm({
  kind,
  personId,
  title,
  subtitle,
  initial,
  onClose,
  onSaved,
}: {
  kind: PersonKind;
  personId: PublicId | null;
  title: string;
  subtitle?: React.ReactNode;
  initial?: PersonFormData;
  onClose: () => void;
  onSaved: (id: PublicId, person: Person) => void;
}) {
  const editing = personId != null;
  const { create, update } = usePersonActions(kind);
  const banks = useBanks();
  const accountTypes = useBankAccountTypes();
  const toast = useToast();
  const [serverErrors, setServerErrors] = useState<{ rut?: string; general?: string }>({});
  const saving = create.isPending || update.isPending;

  const { control, handleSubmit, formState } = useForm<PersonFormData, unknown, PersonFormValid>({
    resolver: zodResolver(personSchema),
    defaultValues: initial ?? EMPTY,
  });
  const errors = formState.errors;

  const save = handleSubmit(async (form) => {
    setServerErrors({});
    const payload = {
      name: form.name.trim(),
      surname: form.surname.trim(),
      rut: form.rut.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      bank: form.bankId,
      bank_account_type: form.bankAccountTypeId,
      account_num: form.accountNum.trim(),
    };
    try {
      const saved = editing ? await update.mutateAsync({ id: personId!, data: payload }) : await create.mutateAsync(payload);
      toast.show(editing ? "Cambios guardados." : `${SINGULAR[kind] === "propietario" ? "Propietario" : "Arrendatario"} creado.`);
      onSaved(saved.id, saved);
    } catch (error) {
      // El RUT repetido se muestra en su campo; lo demás, arriba del formulario.
      const rut = (error as { response?: { data?: { rut?: string[] } } })?.response?.data?.rut?.[0];
      setServerErrors(rut ? { rut } : { general: apiErrorMessage(error, `No se pudo guardar el ${SINGULAR[kind]}.`) });
    }
  });

  return (
    <SidePanel
      open
      onClose={onClose}
      disableDismiss={saving}
      label={TITLE[kind]}
      title={title}
      subtitle={subtitle}
      footer={
        <>
          <Button type="submit" form="form-persona" loading={saving}>
            {editing ? "Guardar cambios" : "Crear"}
          </Button>
          <Button variant="outline" color="neutral" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
        </>
      }
    >
      <form id="form-persona" className="mt-8 space-y-5" noValidate onSubmit={save}>
        {serverErrors.general ? <Alert severity="error">{serverErrors.general}</Alert> : null}
        <div className="grid grid-cols-2 gap-4">
          <Controller
            control={control}
            name="name"
            render={({ field }) => (
              <TextField label="Nombre" {...field} error={Boolean(errors.name)} helperText={errors.name?.message} />
            )}
          />
          <Controller
            control={control}
            name="surname"
            render={({ field }) => (
              <TextField label="Apellidos" {...field} error={Boolean(errors.surname)} helperText={errors.surname?.message} />
            )}
          />
        </div>
        <Controller
          control={control}
          name="rut"
          render={({ field }) => (
            <RutField
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              className="cifra"
              error={serverErrors.rut ?? errors.rut?.message}
            />
          )}
        />
        <div className="grid grid-cols-2 gap-4">
          <Controller
            control={control}
            name="email"
            render={({ field }) => (
              <TextField
                label="Email"
                type="email"
                placeholder="nombre@correo.cl"
                {...field}
                error={Boolean(errors.email)}
                helperText={errors.email?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="phone"
            render={({ field }) => (
              <TextField
                label="Teléfono"
                placeholder="+56 9 1234 5678"
                className="cifra"
                {...field}
                error={Boolean(errors.phone)}
                helperText={errors.phone?.message}
              />
            )}
          />
        </div>
        <fieldset className="space-y-4 border-t border-linea pt-5">
          <legend className="pr-3 text-sm font-medium">
            Datos bancarios
            {kind === "propietarios" ? <span className="font-normal text-tinta-3"> · para liquidaciones</span> : null}
          </legend>
          <Controller
            control={control}
            name="bankId"
            render={({ field }) => (
              <Select
                label="Banco"
                value={field.value ?? ""}
                onChange={(e) => field.onChange(e.target.value ? Number(e.target.value) : null)}
                error={Boolean(errors.bankId)}
                helperText={errors.bankId?.message}
              >
                <option value="">Elige un banco</option>
                {((banks.data ?? []) as Named[]).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            )}
          />
          <div className="grid grid-cols-2 gap-4">
            <Controller
              control={control}
              name="bankAccountTypeId"
              render={({ field }) => (
                <Select
                  label="Tipo de cuenta"
                  value={field.value ?? ""}
                  onChange={(e) => field.onChange(e.target.value ? Number(e.target.value) : null)}
                  error={Boolean(errors.bankAccountTypeId)}
                  helperText={errors.bankAccountTypeId?.message}
                >
                  <option value="">Elige un tipo</option>
                  {((accountTypes.data ?? []) as Named[]).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              )}
            />
            <Controller
              control={control}
              name="accountNum"
              render={({ field }) => (
                <TextField
                  label="Número de cuenta"
                  className="cifra"
                  {...field}
                  error={Boolean(errors.accountNum)}
                  helperText={errors.accountNum?.message}
                />
              )}
            />
          </div>
        </fieldset>
        <p className="text-xs text-tinta-3">El RUT no puede repetirse entre {kind}.</p>
      </form>
    </SidePanel>
  );
}
