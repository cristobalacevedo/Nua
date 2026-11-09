import React, { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Autocomplete,
  Button,
  Checkbox,
  MoneyField,
  Select,
  SidePanel,
  TextField,
  TotalLine,
  Money,
  cn,
  linkClasses,
  useToast,
} from "../ui";
import { api } from "../../utils/api";
import { apiErrorMessage } from "../../utils/apiErrors";
import { addMonths, formatMediumDate } from "../../utils/dates";
import { formatAddress, formatMoney } from "../../utils/formatters";
import { rentalSchema } from "../../utils/schemas";
import { useRentalActions } from "../../hooks/useRental";
import type { Paginated, PaymentMethod, Person, Property } from "../../types/api";
import type { z } from "zod";

type FormValues = z.infer<typeof rentalSchema>;

const DURATIONS = [3, 6, 12, 18, 24, 36];
const METHODS: PaymentMethod[] = ["Transferencia", "Efectivo", "Cheque", "Otro"];

const propertyLabel = (p: Property) =>
  `${formatAddress({ address: `${p.street_name} ${p.num1}`.trim(), unit: p.num2 })} · ${p.town_name}`;
const tenantLabel = (t: Person) => `${t.full_name || `${t.name} ${t.surname}`.trim()} · ${t.rut}`;

/** Primera cuota proporcional a los días del mes de inicio, como sugería el formulario anterior. */
export function suggestedProration(startDate: string, price: number): { amount: number; days: number; monthDays: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate);
  if (!match || !price) return null;
  const monthDays = new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate();
  const days = monthDays - Number(match[3]) + 1;
  return { amount: Math.round((price / monthDays) * days), days, monthDays };
}

/** Cuotas que generará el contrato: igual que RentalViewSet.perform_create (relativedelta y prorrateo). */
export function previewInstallments(
  values: Pick<FormValues, "startDate" | "priceClp" | "durationMonths" | "isProrated" | "proratedAmount">,
) {
  const { startDate, priceClp, durationMonths, isProrated, proratedAmount } = values;
  if (!startDate || !priceClp || !durationMonths) return [];
  return Array.from({ length: durationMonths }, (_, i) => ({
    number: i + 1,
    dueDate: addMonths(startDate, i),
    amount: i === 0 && isProrated && proratedAmount ? proratedAmount : priceClp,
  }));
}

interface NewRentalPanelProps {
  open: boolean;
  onClose: () => void;
  /** Con el id del contrato creado, para abrir su ficha. */
  onCreated: (rentalId: number) => void;
  /** "Hoy" en la zona del usuario: fecha de inicio por defecto. */
  today: string;
  /** Propiedad ya elegida (desde la ficha de una propiedad disponible). */
  initialPropertyId?: number | null;
}

/**
 * Nuevo contrato en el panel lateral: propiedad disponible, arrendatario sin contrato vigente,
 * monto, duración, inicio, método y prorrateo, con la vista previa de las cuotas que se generarán.
 */
export function NewRentalPanel({ open, onClose, onCreated, today, initialPropertyId = null }: NewRentalPanelProps) {
  const { create } = useRentalActions();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const properties = useQuery({
    queryKey: ["properties-all", "available"],
    queryFn: async () =>
      (await api.get<Paginated<Property>>("api/properties/", { params: { available: true, active: true, page_size: 1000 } })).data
        .results,
    enabled: open,
  });
  const tenants = useQuery({
    queryKey: ["tenants-all", "free"],
    queryFn: async () =>
      (await api.get<Paginated<Person>>("api/tenants/", { params: { has_active_rental: false, active: true, page_size: 1000 } }))
        .data.results,
    enabled: open,
  });

  const defaults: FormValues = {
    propertyId: null,
    tenantId: null,
    priceClp: null,
    durationMonths: 12,
    startDate: today,
    paymentMethod: "Transferencia",
    isProrated: false,
    proratedAmount: null,
  };
  const { control, handleSubmit, watch, setValue, reset, formState } = useForm<FormValues>({
    resolver: zodResolver(rentalSchema),
    defaultValues: defaults,
  });

  useEffect(() => {
    if (open) {
      reset({ ...defaults, startDate: today, propertyId: initialPropertyId ?? null });
      setServerError(null);
    }
    // Solo al abrir: `defaults` se arma en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, today, initialPropertyId, reset]);

  const values = watch();
  const installments = previewInstallments(values);
  const total = installments.reduce((sum, i) => sum + i.amount, 0);
  const suggestion = suggestedProration(values.startDate, values.priceClp ?? 0);
  const errors = formState.errors;

  const submit = handleSubmit(async (data) => {
    setServerError(null);
    try {
      const rental = await create.mutateAsync({
        property: data.propertyId!,
        tenant: data.tenantId!,
        price_clp: data.priceClp!,
        duration_months: data.durationMonths,
        start_date: data.startDate,
        payment_method: data.paymentMethod,
        is_prorated: data.isProrated,
        prorated_amount: data.isProrated ? data.proratedAmount : null,
      });
      toast.show(`Contrato creado: se generaron ${data.durationMonths} cuotas.`);
      onCreated(rental.id);
    } catch (error) {
      setServerError(apiErrorMessage(error, "No se pudo crear el contrato. Revisa los datos e intenta de nuevo."));
    }
  });

  const availableCount = properties.data?.length ?? 0;
  const visible =
    installments.length > 6 ? [...installments.slice(0, 3), null, installments[installments.length - 1]] : installments;

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      width="wide"
      disableDismiss={create.isPending}
      label="Arriendo"
      title="Nuevo contrato"
      footer={
        <>
          <Button type="submit" form="form-arriendo" loading={create.isPending}>
            Crear contrato
          </Button>
          <Button variant="outline" color="neutral" onClick={onClose} disabled={create.isPending}>
            Cancelar
          </Button>
        </>
      }
    >
      <form id="form-arriendo" className="mt-8 space-y-5" noValidate onSubmit={submit}>
        {serverError ? <Alert severity="error">{serverError}</Alert> : null}
        <Controller
          control={control}
          name="propertyId"
          render={({ field }) => (
            <Autocomplete<Property>
              label="Propiedad disponible"
              options={properties.data ?? []}
              loading={properties.isLoading}
              value={properties.data?.find((p) => p.id === field.value) ?? null}
              getOptionLabel={propertyLabel}
              getOptionKey={(p) => p.id}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              noOptionsText="No hay propiedades disponibles."
              // El arriendo no se precarga: price_clp de la propiedad es su valor, no el arriendo.
              onChange={(property) => field.onChange(property?.id ?? null)}
              onBlur={field.onBlur}
              error={Boolean(errors.propertyId)}
              helperText={
                errors.propertyId?.message ??
                (properties.isLoading
                  ? undefined
                  : availableCount === 0
                    ? "No hay propiedades disponibles: todas tienen un contrato vigente."
                    : availableCount === 1
                      ? "Solo aparece la única propiedad sin contrato vigente."
                      : `Solo aparecen las ${availableCount} propiedades sin contrato vigente.`)
              }
            />
          )}
        />
        <Controller
          control={control}
          name="tenantId"
          render={({ field }) => (
            <Autocomplete<Person>
              label="Arrendatario"
              options={tenants.data ?? []}
              loading={tenants.isLoading}
              value={tenants.data?.find((t) => t.id === field.value) ?? null}
              getOptionLabel={tenantLabel}
              getOptionKey={(t) => t.id}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              noOptionsText="No hay arrendatarios sin contrato vigente."
              onChange={(tenant) => field.onChange(tenant?.id ?? null)}
              onBlur={field.onBlur}
              error={Boolean(errors.tenantId)}
              helperText={
                errors.tenantId?.message ?? (
                  <>
                    ¿No está?{" "}
                    <Link to="/dashboard/personas?tipo=arrendatarios&nuevo=arrendatario" className={linkClasses}>
                      Crear arrendatario
                    </Link>{" "}
                    ·{" "}
                    <Link to="/dashboard/riesgo" className={linkClasses}>
                      Evaluar su riesgo
                    </Link>{" "}
                    antes de firmar.
                  </>
                )
              }
            />
          )}
        />
        <div className="grid grid-cols-2 gap-4">
          <Controller
            control={control}
            name="priceClp"
            render={({ field }) => (
              <MoneyField
                label="Arriendo mensual"
                placeholder="$450.000"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                error={Boolean(errors.priceClp)}
                helperText={errors.priceClp?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="durationMonths"
            render={({ field }) => (
              <Select label="Duración" value={field.value} onChange={(e) => field.onChange(Number(e.target.value))}>
                {DURATIONS.map((m) => (
                  <option key={m} value={m}>
                    {m} meses
                  </option>
                ))}
              </Select>
            )}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Controller
            control={control}
            name="startDate"
            render={({ field }) => (
              <TextField
                label="Fecha de inicio"
                type="date"
                className="cifra"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                error={Boolean(errors.startDate)}
                helperText={errors.startDate?.message ?? "Las cuotas vencen ese mismo día cada mes."}
              />
            )}
          />
          <Controller
            control={control}
            name="paymentMethod"
            render={({ field }) => (
              <Select label="Método de pago" value={field.value} onChange={(e) => field.onChange(e.target.value)}>
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            )}
          />
        </div>
        <Controller
          control={control}
          name="isProrated"
          render={({ field }) => (
            <Checkbox
              label="La primera cuota va prorrateada"
              checked={field.value}
              onChange={(e) => {
                field.onChange(e.target.checked);
                if (e.target.checked && !values.proratedAmount && suggestion) setValue("proratedAmount", suggestion.amount);
              }}
            />
          )}
        />
        {values.isProrated ? (
          <Controller
            control={control}
            name="proratedAmount"
            render={({ field }) => (
              <MoneyField
                label="Monto de la primera cuota"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                error={Boolean(errors.proratedAmount)}
                helperText={
                  errors.proratedAmount?.message ??
                  (suggestion
                    ? `Sugerido: ${formatMoney(suggestion.amount)}, por ${suggestion.days} de los ${suggestion.monthDays} días del mes.`
                    : undefined)
                }
              />
            )}
          />
        ) : null}
      </form>

      <div className="mt-10 flex items-baseline justify-between gap-4">
        <h3 className="text-lg font-medium">Cuotas que se generarán</h3>
        {installments.length ? (
          <span className="text-xs text-tinta-3">
            {installments.length} cuotas · día {Number(values.startDate.slice(8, 10))} de cada mes
          </span>
        ) : null}
      </div>
      <ol className="mt-2 text-sm" aria-label="Vista previa de las cuotas">
        {installments.length ? (
          visible.map((item) =>
            item ? (
              <li key={item.number} className="grid grid-cols-[3rem_1fr_auto] gap-4 border-b border-linea-2 py-2">
                <span className="cifra text-tinta-3">{String(item.number).padStart(2, "0")}</span>
                <span className="cifra">{formatMediumDate(item.dueDate)}</span>
                <Money amount={item.amount} className="text-right" />
              </li>
            ) : (
              <li key="mas" className="border-b border-linea-2 py-2 text-center text-tinta-3">
                · · · {installments.length - 4} cuotas más · · ·
              </li>
            ),
          )
        ) : (
          <li className={cn("border-b border-linea-2 py-3 text-tinta-3")}>
            Completa el monto y la fecha de inicio para ver el calendario.
          </li>
        )}
      </ol>
      <TotalLine label="Total del contrato" value={<Money amount={total} />} />
      <p className="mt-8 text-xs leading-relaxed text-tinta-3">
        Al crear el contrato la propiedad queda arrendada. Las condiciones no se pueden editar después: para cambiarlas se
        finaliza el contrato y se crea uno nuevo.
      </p>
    </SidePanel>
  );
}
