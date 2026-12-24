import React, { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Autocomplete,
  Button,
  Checkbox,
  Cifra,
  MoneyField,
  Select,
  SidePanel,
  TextField,
  DateField,
  TotalLine,
  UfField,
  cn,
  linkClasses,
  useToast,
} from "../ui";
import { api } from "../../utils/api";
import { apiErrorMessage } from "../../utils/apiErrors";
import { addDays, addMonths, formatMediumDate } from "../../utils/dates";
import { formatAddress, formatMoney } from "../../utils/formatters";
import { rentalSchema } from "../../utils/schemas";
import { formatUfValue } from "../../utils/property";
import { lateFee } from "../../utils/lateFees";
import { ufToClp } from "../../utils/uf";
import { useUf } from "../../hooks/useDashboard";
import { useRentalActions } from "../../hooks/useRental";
import { useHasRisk } from "../../hooks/useMe";
import { PersonFormPanel } from "../person/PersonFormPanel";
import { RiskPanel } from "../risk/RiskPanel";
import type { Paginated, PaymentMethod, Person, Property, PublicId } from "../../types/api";
import type { z } from "zod";

type FormValues = z.infer<typeof rentalSchema>;

/** Atraso del ejemplo que explica la multa. */
const EXAMPLE_DAYS = 10;

const DURATIONS = [3, 6, 12, 18, 24, 36];
const METHODS: PaymentMethod[] = ["Transferencia", "Efectivo", "Cheque", "Otro"];

const propertyLabel = (p: Property) =>
  `${formatAddress({ address: `${p.street_name} ${p.num1}`.trim(), unit: p.num2 })} · ${p.town_name}`;
const tenantLabel = (t: Person) => `${t.full_name || `${t.name} ${t.surname}`.trim()} · ${t.rut}`;

/** Primera cuota proporcional a los días del mes de inicio: en pesos, sin decimales; en UF, con dos. */
export function suggestedProration(
  startDate: string,
  price: number,
  currency: FormValues["currency"] = "CLP",
): { amount: number; days: number; monthDays: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate);
  if (!match || !price) return null;
  const monthDays = new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate();
  const days = monthDays - Number(match[3]) + 1;
  const cents = currency === "UF" ? 100 : 1;
  return { amount: Math.round((price / monthDays) * days * cents) / cents, days, monthDays };
}

/** Cuotas que generará el contrato, en su moneda: igual que build_installments del backend (relativedelta y prorrateo). */
export function previewInstallments(
  values: Pick<FormValues, "startDate" | "price" | "durationMonths" | "isProrated" | "proratedAmount">,
) {
  const { startDate, price, durationMonths, isProrated, proratedAmount } = values;
  if (!startDate || !price || !durationMonths) return [];
  return Array.from({ length: durationMonths }, (_, i) => ({
    number: i + 1,
    dueDate: addMonths(startDate, i),
    amount: i === 0 && isProrated && proratedAmount ? proratedAmount : price,
  }));
}

interface NewRentalPanelProps {
  open: boolean;
  onClose: () => void;
  /** Con el id del contrato creado, para abrir su ficha. */
  onCreated: (rentalId: PublicId) => void;
  /** "Hoy" en la zona del usuario: fecha de inicio por defecto. */
  today: string;
  /** Propiedad ya elegida (desde la ficha de una propiedad disponible). */
  initialPropertyId?: PublicId | null;
}

/**
 * Nuevo contrato en el panel lateral: propiedad disponible, arrendatario sin contrato vigente,
 * monto, duración, inicio, método y prorrateo, con la vista previa de las cuotas que se generarán.
 */
export function NewRentalPanel({ open, onClose, onCreated, today, initialPropertyId = null }: NewRentalPanelProps) {
  const { create } = useRentalActions();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  // "Crear arrendatario" y "Evaluar su riesgo" se abren encima de este, sin perder lo escrito en el contrato.
  const [creatingTenant, setCreatingTenant] = useState(false);
  const [createdTenant, setCreatedTenant] = useState<Person | null>(null);
  const [evaluatingRisk, setEvaluatingRisk] = useState(false);
  const hasRisk = useHasRisk();
  const ufToday = useUf().data?.value ?? null;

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
    currency: "CLP",
    price: null,
    durationMonths: 12,
    startDate: today,
    paymentMethod: "Transferencia",
    isProrated: false,
    proratedAmount: null,
    lateFeeType: "",
    lateFeeValue: null,
    lateFeeGraceDays: null,
  };
  const { control, handleSubmit, watch, setValue, reset, formState } = useForm<FormValues>({
    resolver: zodResolver(rentalSchema),
    defaultValues: defaults,
  });

  useEffect(() => {
    if (open) {
      reset({ ...defaults, startDate: today, propertyId: initialPropertyId ?? null });
      setServerError(null);
      setCreatingTenant(false);
      setCreatedTenant(null);
      setEvaluatingRisk(false);
    }
    // Solo al abrir: `defaults` se arma en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, today, initialPropertyId, reset]);

  const values = watch();
  const installments = previewInstallments(values);
  const total = installments.reduce((sum, i) => sum + i.amount, 0);
  const inUf = values.currency === "UF";
  const suggestion = suggestedProration(values.startDate, values.price ?? 0, values.currency);
  const formatAmount = inUf ? formatUfValue : formatMoney;
  const AmountField = inUf ? UfField : MoneyField;
  /** Pesos con la UF de hoy; null si el contrato es en pesos o no hay UF. */
  const inPesos = (uf: number | null) => (inUf && uf && ufToday ? ufToClp(uf, ufToday) : null);
  const errors = formState.errors;
  // "Con 10 días de atraso son $22.500": la multa se entiende mejor con una cuota de ejemplo.
  const monthly = inUf ? inPesos(values.price) : values.price;
  const exampleDue = values.startDate || today;
  const example =
    values.lateFeeType && values.lateFeeValue && monthly
      ? lateFee(
          { type: values.lateFeeType, value: String(values.lateFeeValue), grace_days: values.lateFeeGraceDays ?? 0 },
          exampleDue,
          addDays(exampleDue, EXAMPLE_DAYS),
          monthly,
        )
      : null;

  const submit = handleSubmit(async (data) => {
    setServerError(null);
    try {
      const rental = await create.mutateAsync({
        property: data.propertyId!,
        tenant: data.tenantId!,
        duration_months: data.durationMonths,
        start_date: data.startDate,
        payment_method: data.paymentMethod,
        is_prorated: data.isProrated,
        ...(data.currency === "UF"
          ? {
              is_uf: true,
              price_uf: data.price!.toFixed(2),
              prorated_uf: data.isProrated ? data.proratedAmount!.toFixed(2) : null,
            }
          : { is_uf: false, price_clp: data.price!, prorated_amount: data.isProrated ? data.proratedAmount : null }),
        ...(data.lateFeeType
          ? {
              late_fee_type: data.lateFeeType,
              late_fee_value: data.lateFeeValue!.toFixed(2),
              late_fee_grace_days: data.lateFeeGraceDays ?? 0,
            }
          : {}),
      });
      toast.show(`Contrato creado: se generaron ${data.durationMonths} cuotas.`);
      onCreated(rental.id);
    } catch (error) {
      setServerError(apiErrorMessage(error, "No se pudo crear el contrato. Revisa los datos e intenta de nuevo."));
    }
  });

  // El recién creado se muestra aunque la lista de arrendatarios libres todavía no se haya refrescado.
  const tenantOptions =
    createdTenant && !tenants.data?.some((t) => t.id === createdTenant.id)
      ? [createdTenant, ...(tenants.data ?? [])]
      : (tenants.data ?? []);
  const tenantCreated = (id: PublicId, person: Person) => {
    setCreatedTenant(person);
    setValue("tenantId", id, { shouldValidate: true, shouldDirty: true });
    setCreatingTenant(false);
  };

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
              options={tenantOptions}
              loading={tenants.isLoading}
              value={tenantOptions.find((t) => t.id === field.value) ?? null}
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
                    <button
                      type="button"
                      className={cn(linkClasses, "tactil-sobre")}
                      onClick={() => setCreatingTenant(true)}
                      disabled={create.isPending}
                    >
                      Crear arrendatario
                    </button>
                    {hasRisk ? (
                      <>
                        {" "}
                        ·{" "}
                        <button
                          type="button"
                          className={cn(linkClasses, "tactil-sobre")}
                          onClick={() => setEvaluatingRisk(true)}
                          disabled={create.isPending}
                        >
                          Evaluar su riesgo
                        </button>{" "}
                        antes de firmar.
                      </>
                    ) : null}
                  </>
                )
              }
            />
          )}
        />
        <div className="flex items-start gap-3">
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
                  // El monto escrito no sirve en la otra moneda.
                  setValue("price", null);
                  setValue("proratedAmount", null);
                }}
              >
                <option value="CLP">Pesos</option>
                <option value="UF">UF</option>
              </Select>
            )}
          />
          <Controller
            control={control}
            name="price"
            render={({ field }) => (
              <AmountField
                key={values.currency}
                label="Arriendo mensual"
                placeholder={inUf ? "18,50" : "$450.000"}
                containerClassName="flex-1"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                error={Boolean(errors.price)}
                helperText={
                  errors.price?.message ??
                  (inPesos(field.value) ? `${formatMoney(inPesos(field.value))} con la UF de hoy` : undefined)
                }
              />
            )}
          />
        </div>
        {inUf ? (
          <p className="text-xs leading-relaxed text-tinta-3">
            Cada cuota se cobra en pesos con la UF del día en que vence. Si se paga antes, con la UF del día del pago.
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-4">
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
          <Controller
            control={control}
            name="startDate"
            render={({ field }) => (
              <DateField
                ref={field.ref}
                label="Fecha de inicio"
                today={today}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                error={Boolean(errors.startDate)}
                helperText={errors.startDate?.message ?? "Las cuotas vencen ese mismo día cada mes."}
              />
            )}
          />
        </div>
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
              <AmountField
                key={values.currency}
                label="Monto de la primera cuota"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                error={Boolean(errors.proratedAmount)}
                helperText={
                  errors.proratedAmount?.message ??
                  (suggestion
                    ? `Sugerido: ${formatAmount(suggestion.amount)}, por ${suggestion.days} de los ${suggestion.monthDays} días del mes.`
                    : undefined)
                }
              />
            )}
          />
        ) : null}
        <Controller
          control={control}
          name="lateFeeType"
          render={({ field }) => (
            <Select
              label="Multa por atraso"
              value={field.value}
              onChange={(e) => {
                field.onChange(e.target.value);
                setValue("lateFeeValue", null);
              }}
              helperText={values.lateFeeType ? undefined : "Solo si está escrita en el contrato."}
            >
              <option value="">Sin multa</option>
              <option value="daily">Porcentaje del arriendo por día</option>
              <option value="fixed">Monto fijo por cuota</option>
            </Select>
          )}
        />
        {values.lateFeeType ? (
          <>
            <div className="grid grid-cols-2 gap-4">
              <Controller
                control={control}
                name="lateFeeValue"
                render={({ field }) => {
                  const Field = values.lateFeeType === "daily" ? UfField : MoneyField;
                  return (
                    <Field
                      key={values.lateFeeType}
                      label={values.lateFeeType === "daily" ? "Porcentaje por día" : "Monto de la multa"}
                      placeholder={values.lateFeeType === "daily" ? "0,50" : "$20.000"}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      error={Boolean(errors.lateFeeValue)}
                      helperText={errors.lateFeeValue?.message}
                    />
                  );
                }}
              />
              <Controller
                control={control}
                name="lateFeeGraceDays"
                render={({ field }) => (
                  <TextField
                    label="Días de gracia"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={30}
                    placeholder="0"
                    className="cifra"
                    value={field.value ?? ""}
                    onChange={(e) => field.onChange(e.target.value === "" ? null : Number(e.target.value))}
                    onBlur={field.onBlur}
                    error={Boolean(errors.lateFeeGraceDays)}
                    helperText={errors.lateFeeGraceDays?.message}
                  />
                )}
              />
            </div>
            {example != null ? (
              <p className="text-xs leading-relaxed text-tinta-3">
                Con {EXAMPLE_DAYS} días de atraso, la multa sería de <Cifra>{formatMoney(example)}</Cifra>. Nunca pasa del monto de la
                cuota y, al registrar el pago, puedes no cobrarla.
              </p>
            ) : null}
          </>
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
                <Cifra className="whitespace-nowrap text-right">{formatAmount(item.amount)}</Cifra>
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
      <TotalLine label="Total del contrato" value={<Cifra className="whitespace-nowrap">{formatAmount(total)}</Cifra>} />
      {inPesos(total) ? (
        <p className="mt-2 text-right text-xs text-tinta-3">
          <Cifra>{formatMoney(inPesos(total))}</Cifra> con la UF de hoy
        </p>
      ) : null}
      <p className="mt-8 text-xs leading-relaxed text-tinta-3">
        Al crear el contrato la propiedad queda arrendada. Las condiciones no se pueden editar después: para cambiarlas se
        finaliza el contrato y se crea uno nuevo.
      </p>

      {/* Fuera del <form>: el submit del arrendatario no debe llegar (por el árbol de React) al del contrato. */}
      <PersonFormPanel
        open={creatingTenant}
        kind="arrendatarios"
        subtitle="Al crearlo queda elegido en el nuevo contrato."
        onClose={() => setCreatingTenant(false)}
        onSaved={tenantCreated}
      />
      {hasRisk ? (
        <RiskPanel
          open={evaluatingRisk}
          onClose={() => setEvaluatingRisk(false)}
          tenant={tenantOptions.find((t) => t.id === values.tenantId) ?? null}
          property={properties.data?.find((p) => p.id === values.propertyId) ?? null}
          rent={inUf ? inPesos(values.price) : values.price}
          durationMonths={values.durationMonths}
        />
      ) : null}
    </SidePanel>
  );
}
