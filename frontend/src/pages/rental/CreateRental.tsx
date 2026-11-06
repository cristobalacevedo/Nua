import { useState, useEffect, useRef } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { rentalSchema, RentalFormData } from "../../utils/schemas.ts";
import { useProperties, useTenants } from "../../hooks/useCoreData.ts";
import { api } from "../../utils/api.ts";
import { toLocalISODate } from "../../utils/dates";
import { useAuthStore } from "../../store/useAuthStore";
import { Link, useNavigate } from "react-router-dom";
import {
  Alert,
  ArrowBackRoundedIcon,
  Autocomplete,
  Button,
  Card,
  Checkbox,
  Divider,
  PersonAddRoundedIcon,
  PsychologyIcon,
  Snackbar,
  Stepper,
  TextField,
  buttonClasses,
  labelClasses,
} from "../../components/ui";
import { scoringService, ScoringResult } from "../../services/scoringService";
import { QuickCreateTenantDialog } from "./components/QuickCreateTenantDialog.tsx";

const steps = ["Configuración del Contrato", "Revisión y Confirmación"];

const CreateRental: React.FC = () => {
  const navigate = useNavigate();
  const [activeStep, setActiveStep] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [quickTenantModalOpen, setQuickTenantModalOpen] = useState(false);
  
  // Synchronous submit flag to prevent rapid double-clicks
  const isSubmitTriggered = useRef(false);

  const { data: properties = [], isLoading: loadingProps } = useProperties();
  const { data: tenants = [], isLoading: loadingTenants } = useTenants();

  const availableProperties = properties.filter((p: any) => Boolean(p.available));
  const userTimeZone = useAuthStore((state) => state.user?.timezone);

  const { control, handleSubmit, watch, setValue, trigger, formState: { errors } } = useForm<RentalFormData>({
    resolver: zodResolver(rentalSchema),
    defaultValues: {
      propertyId: "",
      tenantId: "",
      priceClp: 0,
      durationMonths: 12,
      // "Hoy" en la zona del usuario; toISOString() daba el día UTC ("mañana" en Chile de noche).
      startDate: toLocalISODate(new Date(), userTimeZone),
      isProrated: false,
      proratedAmount: 0,
    }
  });

  const formData = watch();
  const selectedProperty = properties.find((p: any) => String(p.id) === String(formData.propertyId));
  const selectedTenant = tenants.find((t: any) => String(t.id) === String(formData.tenantId));

  const [snackbar, setSnackbar] = useState({
    open: false,
    message: "",
    severity: "success" as "success" | "error" | "warning" | "info",
  });

  // Estado para evaluación con IA
  const [aiScore, setAiScore] = useState<ScoringResult | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);

  const handleEvaluateAi = async () => {
    setLoadingAi(true);
    try {
      const res = await scoringService.predict({
        comuna: selectedProperty?.town_name || "Santiago",
        tipo_propiedad: selectedProperty?.property_type_name === "Casa" ? "Casa" : "Departamento",
        monto_arriendo_clp: formData.priceClp || 450000,
        sueldo_liquido_clp: Math.round((formData.priceClp || 450000) * 3.3),
        duracion_meses: formData.durationMonths || 12,
        edad_arrendatario: 35,
        antiguedad_laboral_meses: 24,
        morosidad_previa_dicom: 0,
        atrasos_ultimos_6m: 0,
        dias_atraso_promedio: 0.0,
      });
      setAiScore(res);
    } catch (err) {
      console.error("Error evaluando scoring IA", err);
    } finally {
      setLoadingAi(false);
    }
  };

  // Calculate suggested prorated amount
  useEffect(() => {
    if (formData.isProrated && formData.startDate && formData.priceClp) {
        const start = new Date(formData.startDate + 'T12:00:00');
        const lastDayOfMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
        const daysRemaining = lastDayOfMonth - start.getDate() + 1;
        
        const suggested = Math.round((formData.priceClp / lastDayOfMonth) * daysRemaining);
        setValue("proratedAmount", suggested);
    }
  }, [formData.isProrated, formData.startDate, formData.priceClp, setValue]);

  const handleTenantCreated = (newTenant: any) => {
    setValue("tenantId", String(newTenant.id), { shouldValidate: true });
    setSnackbar({
      open: true,
      message: `Arrendatario ${newTenant.name} ${newTenant.surname} registrado y asignado exitosamente`,
      severity: "success",
    });
  };

  const handleNext = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (activeStep === 0) {
      const isValid = await trigger(["propertyId", "tenantId", "priceClp", "durationMonths", "startDate"]);
      if (!isValid) {
        setSnackbar({
          open: true,
          message: "Por favor complete todos los campos requeridos correctamente.",
          severity: "warning",
        });
        return;
      }
      setActiveStep(1);
    }
  };

  const onSubmit = async (data: any) => {
    if (isSubmitTriggered.current) return;
    isSubmitTriggered.current = true;
    setIsSubmitting(true);
    try {
      const payload = {
        property: Number(data.propertyId),
        tenant: Number(data.tenantId),
        price_clp: data.priceClp,
        duration_months: data.durationMonths,
        start_date: data.startDate,
        is_prorated: data.isProrated,
        prorated_amount: data.isProrated ? data.proratedAmount : null,
        payment_method: "Transferencia", 
        active: true,
      };

      await api.post("api/rentals/", payload);
      setSnackbar({
        open: true,
        message: "Arriendo creado con éxito",
        severity: "success",
      });
      setTimeout(() => navigate("/dashboard/arriendos"), 1000);
    } catch (error: any) {
      isSubmitTriggered.current = false;
      setIsSubmitting(false);
      const errorMsg = error.response?.data?.detail || error.response?.data?.message || "Error al crear el arriendo";
      setSnackbar({
        open: true,
        message: errorMsg,
        severity: "error",
      });
    }
  };

  const handleConfirmSubmit = (e: React.MouseEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    handleSubmit(
      onSubmit,
      (errors) => {
        console.warn("Validation failed on confirm:", errors);
        isSubmitTriggered.current = false;
        setIsSubmitting(false);
      }
    )(e);
  };

  const translateType = (name?: string) => {
    if (name === 'Flat') return 'Departamento';
    if (name === 'House') return 'Casa';
    if (name === 'Office') return 'Oficina';
    if (name === 'Commercial') return 'Comercial';
    if (name === 'Storage') return 'Bodega';
    if (name === 'Land') return 'Parcela/Terreno';
    if (name === 'Parking') return 'Estacionamiento';
    if (name === 'Industrial') return 'Industrial';
    return name || "";
  };

  const summaryLabel = "text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500";

  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/dashboard/arriendos" className={buttonClasses({ variant: "ghost", className: "-ml-3 mb-4" })}>
        <ArrowBackRoundedIcon />
        Volver
      </Link>

      <h1 className="mb-6 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Nuevo Contrato de Arriendo</h1>

      <Stepper steps={steps} activeStep={activeStep} className="mb-8" />

      <form noValidate onSubmit={(e) => { e.preventDefault(); }}>
        {activeStep === 0 && (
          <Card className="p-6 sm:p-8">
            <div className="grid grid-cols-12 gap-5">
              <div className="col-span-12">
                <Controller
                  name="propertyId"
                  control={control}
                  render={({ field }) => (
                    <Autocomplete
                      options={availableProperties}
                      getOptionLabel={(p: any) => `${p.street_name} ${p.num1}, ${p.town_name || ""} (${translateType(p.property_type_name)})`}
                      getOptionKey={(p: any) => p.id}
                      value={availableProperties.find((p: any) => String(p.id) === String(field.value)) || null}
                      onChange={(newValue: any) => {
                        field.onChange(newValue ? String(newValue.id) : "");
                      }}
                      isOptionEqualToValue={(option: any, value: any) => String(option.id) === String(value.id)}
                      label="Propiedad Disponible"
                      placeholder="Buscar por dirección o comuna..."
                      loading={loadingProps}
                      error={!!errors.propertyId}
                      helperText={errors.propertyId?.message}
                      noOptionsText="No hay propiedades disponibles"
                    />
                  )}
                />
              </div>

              <div className="col-span-12">
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="rental-tenant" className={`${labelClasses} !mb-0 after:ml-0.5 after:text-red-500 after:content-['*']`}>
                    Arrendatario
                  </label>
                  <Button
                    size="sm"
                    variant="ghost"
                    startIcon={<PersonAddRoundedIcon />}
                    onClick={() => setQuickTenantModalOpen(true)}
                  >
                    Nuevo Arrendatario
                  </Button>
                </div>
                <Controller
                  name="tenantId"
                  control={control}
                  render={({ field }) => (
                    <Autocomplete
                      id="rental-tenant"
                      options={tenants}
                      getOptionLabel={(t: any) => `${t.name} ${t.surname} - ${t.rut}`}
                      getOptionKey={(t: any) => t.id}
                      value={tenants.find((t: any) => String(t.id) === String(field.value)) || null}
                      onChange={(newValue: any) => {
                        field.onChange(newValue ? String(newValue.id) : "");
                      }}
                      isOptionEqualToValue={(option: any, value: any) => String(option.id) === String(value.id)}
                      placeholder="Buscar por nombre o RUT..."
                      loading={loadingTenants}
                      error={!!errors.tenantId}
                      helperText={errors.tenantId?.message}
                      noOptionsText={
                        <div className="py-2 text-center">
                          <p className="mb-2 text-sm text-slate-500 dark:text-slate-400">No hay arrendatarios registrados</p>
                          <Button
                            size="sm"
                            variant="outline"
                            startIcon={<PersonAddRoundedIcon />}
                            onClick={() => setQuickTenantModalOpen(true)}
                          >
                            Crear nuevo arrendatario
                          </Button>
                        </div>
                      }
                    />
                  )}
                />
              </div>

              <div className="col-span-12 sm:col-span-6">
                <Controller
                  name="priceClp"
                  control={control}
                  render={({ field }) => (
                    <TextField
                      {...field}
                      label="Valor Mensual Arriendo (CLP)"
                      required
                      inputMode="numeric"
                      placeholder="Ej: 450.000"
                      error={!!errors.priceClp}
                      helperText={errors.priceClp?.message || "Canon de arriendo mensual acordado"}
                      value={field.value ? Number(field.value).toLocaleString("es-CL") : ""}
                      onChange={(e) => {
                        const clean = e.target.value.replace(/\D/g, '');
                        field.onChange(clean ? Number(clean) : 0);
                      }}
                    />
                  )}
                />
              </div>

              <div className="col-span-12 sm:col-span-6">
                <Controller
                  name="durationMonths"
                  control={control}
                  render={({ field }) => (
                    <TextField
                      {...field}
                      type="number"
                      label="Duración (Meses)"
                      error={!!errors.durationMonths}
                      helperText={errors.durationMonths?.message}
                      onChange={(e) => field.onChange(Number(e.target.value))}
                    />
                  )}
                />
              </div>

              <div className="col-span-12 sm:col-span-6">
                <Controller
                  name="startDate"
                  control={control}
                  render={({ field }) => (
                    <TextField
                      {...field}
                      type="date"
                      label="Fecha de Inicio"
                      error={!!errors.startDate}
                      helperText={errors.startDate?.message}
                    />
                  )}
                />
              </div>

              <div className="col-span-12 flex items-center sm:col-span-6 sm:pt-6">
                 <Controller
                    name="isProrated"
                    control={control}
                    render={({ field }) => (
                        <Checkbox
                            label="¿Primer mes prorrateado?"
                            checked={field.value}
                            onChange={(e) => field.onChange(e.target.checked)}
                        />
                    )}
                 />
              </div>

              {formData.isProrated && (
                  <div className="col-span-12">
                    <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
                        <Controller
                            name="proratedAmount"
                            control={control}
                            render={({ field }) => (
                                <TextField
                                    {...field}
                                    label="Monto Prorrateado (Primer Pago)"
                                    inputMode="numeric"
                                    helperText="Calculado automáticamente basado en días restantes del mes, pero puede editarlo."
                                    startAdornment={<span className="text-sm font-semibold">$</span>}
                                    value={field.value ? Number(field.value).toLocaleString("es-CL") : ""}
                                    onChange={(e) => {
                                      const clean = e.target.value.replace(/\D/g, '');
                                      field.onChange(clean ? Number(clean) : 0);
                                    }}
                                />
                            )}
                        />
                    </div>
                  </div>
              )}
            </div>
          </Card>
        )}

        {activeStep === 1 && (
          <Card className="p-6 shadow-lg sm:p-8">
            <h2 className="text-lg font-bold text-blue-700 dark:text-blue-400">Resumen del Contrato</h2>
            <Divider className="my-4" />
            <div className="grid grid-cols-12 gap-6">
              <div className="col-span-12 sm:col-span-6">
                <p className={summaryLabel}>Propiedad</p>
                <p className="mt-1 font-semibold text-slate-900 dark:text-white">{selectedProperty?.street_name} {selectedProperty?.num1}</p>
                <p className="text-sm text-slate-500 dark:text-slate-400">{selectedProperty?.town_name}</p>
              </div>
              <div className="col-span-12 sm:col-span-6">
                <p className={summaryLabel}>Arrendatario</p>
                <p className="mt-1 font-semibold text-slate-900 dark:text-white">{selectedTenant?.name} {selectedTenant?.surname}</p>
                <p className="text-sm text-slate-500 dark:text-slate-400">RUT: {selectedTenant?.rut}</p>
              </div>
              <div className="col-span-12 sm:col-span-4">
                <p className={summaryLabel}>Valor Mensual</p>
                <p className="mt-1 text-xl font-bold text-blue-700 dark:text-blue-400">${formData.priceClp.toLocaleString("es-CL")}</p>
              </div>
              <div className="col-span-12 sm:col-span-4">
                <p className={summaryLabel}>Duración</p>
                <p className="mt-1 font-semibold text-slate-900 dark:text-white">{formData.durationMonths} meses</p>
              </div>
              <div className="col-span-12 sm:col-span-4">
                <p className={summaryLabel}>Inicia el</p>
                <p className="mt-1 font-semibold text-slate-900 dark:text-white">{new Date(formData.startDate + 'T12:00:00').toLocaleDateString("es-CL")}</p>
              </div>
              {formData.isProrated && (
                <div className="col-span-12">
                   <Alert severity="info">
                      El primer pago será de <strong>${formData.proratedAmount?.toLocaleString("es-CL")}</strong> (Prorrateado).
                   </Alert>
                </div>
              )}

              {/* Evaluación con IA */}
              <div className="col-span-12">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <PsychologyIcon className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        Evaluación Predictiva de Riesgo IA (LightGBM)
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleEvaluateAi}
                      loading={loadingAi}
                      startIcon={<PsychologyIcon />}
                    >
                      {aiScore ? "Reevaluar con IA" : "Evaluar Riesgo con IA"}
                    </Button>
                  </div>
                  {aiScore && (
                    <Alert severity={aiScore.risk_color} variant="outlined" className="mt-4 !bg-white dark:!bg-slate-900">
                      <strong>Score: {aiScore.risk_score}/100 (Riesgo {aiScore.risk_level})</strong> — Probabilidad estimada de mora: {aiScore.delinquency_percentage}%
                      <br />
                      {aiScore.recommendation}
                    </Alert>
                  )}
                </div>
              </div>
            </div>
          </Card>
        )}

        <div className="mt-8 flex justify-between">
          <Button
            key="btn-back"
            variant="ghost"
            color="neutral"
            disabled={activeStep === 0}
            onClick={() => setActiveStep(prev => prev - 1)}
          >
            Atrás
          </Button>
          {activeStep < 1 ? (
            <Button key="btn-next" onClick={handleNext}>
              Siguiente
            </Button>
          ) : (
            <Button
              key="btn-confirm"
              color="success"
              onClick={handleConfirmSubmit}
              loading={isSubmitting}
            >
              {isSubmitting ? "Guardando..." : "Confirmar y Activar Arriendo"}
            </Button>
          )}
        </div>
      </form>

      <Snackbar
        open={snackbar.open}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        severity={snackbar.severity}
        message={snackbar.message}
      />

      <QuickCreateTenantDialog
        open={quickTenantModalOpen}
        onClose={() => setQuickTenantModalOpen(false)}
        onTenantCreated={handleTenantCreated}
      />
    </div>
  );
};

export default CreateRental;
