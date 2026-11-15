import React, { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, Autocomplete, Button, MoneyField, Select, SidePanel, TextField, useToast } from "../ui";
import { useExpenseActions } from "../../hooks/useExpenses";
import { usePropertyOptions } from "../../hooks/useProperties";
import { apiErrorMessage } from "../../utils/apiErrors";
import { EXPENSE_CATEGORIES } from "../../utils/expenses";
import { formatMoney } from "../../utils/formatters";
import { propertyAddress } from "../../utils/property";
import { expenseSchema, type ExpenseFormData } from "../../utils/schemas";
import type { Property, PublicId } from "../../types/api";

interface ExpenseFormPanelProps {
  open: boolean;
  onClose: () => void;
  /** Con el id del gasto creado, para abrir su ficha. */
  onSaved: (id: PublicId) => void;
  /** "Hoy" en la zona del usuario: fecha por defecto y máxima. */
  today: string;
  /** Propiedad ya elegida (el filtro de la página). */
  initialPropertyId?: PublicId | null;
}

/** Registrar un gasto en el panel, con la boleta o factura adjunta (anexos/mockup/libro/gastos.html). */
export function ExpenseFormPanel(props: ExpenseFormPanelProps) {
  if (!props.open) return null;
  return <ExpenseForm {...props} />;
}

function ExpenseForm({ onClose, onSaved, today, initialPropertyId = null }: ExpenseFormPanelProps) {
  const { create } = useExpenseActions();
  const properties = usePropertyOptions();
  const toast = useToast();
  const [invoice, setInvoice] = useState<File | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const schema = useMemo(() => expenseSchema(today), [today]);

  const { control, handleSubmit, formState } = useForm<ExpenseFormData>({
    resolver: zodResolver(schema),
    defaultValues: { propertyId: initialPropertyId, category: "Mantenimiento", amount: null, description: "", date: today },
  });
  const errors = formState.errors;
  const list = properties.data ?? [];

  const save = handleSubmit(async (form) => {
    setServerError(null);
    try {
      const saved = await create.mutateAsync({
        property: form.propertyId!,
        category: form.category,
        amount: form.amount!,
        description: form.description.trim(),
        date: form.date,
        invoice,
      });
      toast.show(`Gasto registrado: ${formatMoney(form.amount)}.`);
      onSaved(saved.id);
    } catch (error) {
      setServerError(apiErrorMessage(error, "No se pudo registrar el gasto. Revisa los datos e intenta de nuevo."));
    }
  });

  return (
    <SidePanel
      open
      onClose={onClose}
      disableDismiss={create.isPending}
      label="Gasto"
      title="Registrar gasto"
      footer={
        <>
          <Button type="submit" form="form-gasto" loading={create.isPending}>
            Guardar gasto
          </Button>
          <Button variant="outline" color="neutral" onClick={onClose} disabled={create.isPending}>
            Cancelar
          </Button>
        </>
      }
    >
      <form id="form-gasto" className="mt-8 space-y-5" noValidate onSubmit={save}>
        {serverError ? <Alert severity="error">{serverError}</Alert> : null}
        <Controller
          control={control}
          name="propertyId"
          render={({ field }) => (
            <Autocomplete<Property>
              label="Propiedad"
              options={list}
              loading={properties.isLoading}
              value={list.find((p) => p.id === field.value) ?? null}
              getOptionLabel={(p) => `${propertyAddress(p)} · ${p.town_name}`}
              getOptionKey={(p) => p.id}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              noOptionsText="No hay propiedades."
              onChange={(p) => field.onChange(p?.id ?? null)}
              error={Boolean(errors.propertyId)}
              helperText={errors.propertyId?.message}
            />
          )}
        />
        <div className="grid grid-cols-2 gap-4">
          <Controller
            control={control}
            name="category"
            render={({ field }) => (
              <Select label="Categoría" value={field.value} onChange={(e) => field.onChange(e.target.value)}>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            )}
          />
          <Controller
            control={control}
            name="amount"
            render={({ field }) => (
              <MoneyField
                label="Monto"
                placeholder="$95.000"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                error={Boolean(errors.amount)}
                helperText={errors.amount?.message}
              />
            )}
          />
        </div>
        <Controller
          control={control}
          name="description"
          render={({ field }) => (
            <TextField
              label="Descripción"
              placeholder="Reparación de calefont"
              {...field}
              error={Boolean(errors.description)}
              helperText={errors.description?.message}
            />
          )}
        />
        <div className="grid grid-cols-2 gap-4">
          <Controller
            control={control}
            name="date"
            render={({ field }) => (
              <TextField
                label="Fecha"
                type="date"
                className="cifra"
                max={today}
                {...field}
                error={Boolean(errors.date)}
                helperText={errors.date?.message}
              />
            )}
          />
          <label className="block text-sm">
            <span className="mb-1.5 block text-xs text-tinta-3">Boleta o factura</span>
            <input
              type="file"
              accept="image/*"
              aria-label="Boleta o factura"
              className="block w-full pt-2 text-xs text-tinta-2 file:mr-3 file:rounded-sm file:border file:border-linea file:bg-papel file:px-3 file:py-1.5 file:text-xs file:text-tinta"
              onChange={(e) => setInvoice(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>
      </form>
    </SidePanel>
  );
}
