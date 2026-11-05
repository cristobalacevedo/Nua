import { useState, useEffect, useRef } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { rentalSchema, RentalFormData } from "../../utils/schemas.ts";
import { useProperties, useTenants } from "../../hooks/useCoreData.ts";
import { api } from "../../utils/api.ts";
import { toLocalISODate } from "../../utils/dates";
import { useAuthStore } from "../../store/useAuthStore";
import {
  Alert,
  Box,
  Typography,
  TextField,
  Button,
  Snackbar,
  MenuItem,
  Step,
  Stepper,
  StepLabel,
  CircularProgress,
  Grid,
  Divider,
  Paper,
  FormControlLabel,
  Checkbox,
  InputAdornment,
  Autocomplete,
} from "@mui/material";
import { Link, useNavigate } from "react-router-dom";
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import PsychologyIcon from '@mui/icons-material/Psychology';
import PersonAddRoundedIcon from '@mui/icons-material/PersonAddRounded';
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

  return (
    <Box sx={{ maxWidth: 900, mx: "auto", p: 2 }}>
      <Button 
        component={Link}
        to="/dashboard/arriendos"
        startIcon={<ArrowBackRoundedIcon />} 
        sx={{ mb: 3 }}
      >
        Volver
      </Button>

      <Typography variant="h4" gutterBottom fontWeight="bold">Nuevo Contrato de Arriendo</Typography>

      <Stepper activeStep={activeStep} alternativeLabel sx={{ mb: 4 }}>
        {steps.map((label) => <Step key={label}><StepLabel>{label}</StepLabel></Step>)}
      </Stepper>

      <Box component="form" noValidate onSubmit={(e) => { e.preventDefault(); }}>
        {activeStep === 0 && (
          <Paper variant="outlined" sx={{ p: 4, borderRadius: 2 }}>
            <Grid container spacing={3}>
              <Grid size={{ xs: 12 }}>
                <Controller
                  name="propertyId"
                  control={control}
                  render={({ field }) => (
                    <Autocomplete
                      options={availableProperties}
                      getOptionLabel={(p: any) => 
                        `${p.street_name} ${p.num1}, ${p.town_name || ""} (${(() => {
                          const name = p.property_type_name;
                          if (name === 'Flat') return 'Departamento';
                          if (name === 'House') return 'Casa';
                          if (name === 'Office') return 'Oficina';
                          if (name === 'Commercial') return 'Comercial';
                          if (name === 'Storage') return 'Bodega';
                          if (name === 'Land') return 'Parcela/Terreno';
                          if (name === 'Parking') return 'Estacionamiento';
                          if (name === 'Industrial') return 'Industrial';
                          return name || "";
                        })()})`
                      }
                      value={availableProperties.find((p: any) => String(p.id) === String(field.value)) || null}
                      onChange={(_, newValue) => {
                        field.onChange(newValue ? String(newValue.id) : "");
                      }}
                      isOptionEqualToValue={(option, value) => String(option.id) === String(value.id)}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          label="Propiedad Disponible"
                          error={!!errors.propertyId}
                          helperText={errors.propertyId?.message}
                          fullWidth
                        />
                      )}
                      noOptionsText="No hay propiedades disponibles"
                    />
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12 }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600, color: "text.primary" }}>
                    Arrendatario *
                  </Typography>
                  <Button
                    size="small"
                    variant="text"
                    startIcon={<PersonAddRoundedIcon fontSize="small" />}
                    onClick={() => setQuickTenantModalOpen(true)}
                    sx={{ textTransform: "none", fontWeight: 600 }}
                  >
                    + Nuevo Arrendatario
                  </Button>
                </Box>
                <Controller
                  name="tenantId"
                  control={control}
                  render={({ field }) => (
                    <Autocomplete
                      options={tenants}
                      getOptionLabel={(t: any) => `${t.name} ${t.surname} - ${t.rut}`}
                      value={tenants.find((t: any) => String(t.id) === String(field.value)) || null}
                      onChange={(_, newValue) => {
                        field.onChange(newValue ? String(newValue.id) : "");
                      }}
                      isOptionEqualToValue={(option, value) => String(option.id) === String(value.id)}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          placeholder="Buscar por nombre o RUT..."
                          error={!!errors.tenantId}
                          helperText={errors.tenantId?.message}
                          fullWidth
                        />
                      )}
                      noOptionsText={
                        <Box sx={{ py: 1.5, textAlign: "center" }}>
                          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                            No hay arrendatarios registrados
                          </Typography>
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<PersonAddRoundedIcon />}
                            onClick={() => setQuickTenantModalOpen(true)}
                            sx={{ textTransform: "none" }}
                          >
                            Crear nuevo arrendatario
                          </Button>
                        </Box>
                      }
                    />
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <Controller
                  name="priceClp"
                  control={control}
                  render={({ field }) => (
                    <TextField
                      {...field}
                      fullWidth
                      label="Valor Mensual Arriendo (CLP) *"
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
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <Controller
                  name="durationMonths"
                  control={control}
                  render={({ field }) => (
                    <TextField
                      {...field}
                      type="number"
                      fullWidth
                      label="Duración (Meses)"
                      error={!!errors.durationMonths}
                      helperText={errors.durationMonths?.message}
                      onChange={(e) => field.onChange(Number(e.target.value))}
                    />
                  )}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <Controller
                  name="startDate"
                  control={control}
                  render={({ field }) => (
                    <TextField
                      {...field}
                      type="date"
                      fullWidth
                      label="Fecha de Inicio"
                      InputLabelProps={{ shrink: true }}
                      error={!!errors.startDate}
                      helperText={errors.startDate?.message}
                    />
                  )}
                />
              </Grid>
              
              <Grid size={{ xs: 12, sm: 6 }} display="flex" alignItems="center">
                 <Controller
                    name="isProrated"
                    control={control}
                    render={({ field }) => (
                        <FormControlLabel 
                            control={<Checkbox checked={field.value} onChange={(e) => field.onChange(e.target.checked)} />} 
                            label="¿Primer mes prorrateado?" 
                        />
                    )}
                 />
              </Grid>

              {formData.isProrated && (
                  <Grid size={{ xs: 12 }}>
                    <Box sx={{ bgcolor: 'action.hover', p: 2, borderRadius: 2 }}>
                        <Controller
                            name="proratedAmount"
                            control={control}
                            render={({ field }) => (
                                <TextField
                                    {...field}
                                    fullWidth
                                    label="Monto Prorrateado (Primer Pago)"
                                    helperText="Calculado automáticamente basado en días restantes del mes, pero puede editarlo."
                                    InputProps={{
                                        startAdornment: <InputAdornment position="start">$</InputAdornment>,
                                    }}
                                    value={field.value ? Number(field.value).toLocaleString("es-CL") : ""}
                                    onChange={(e) => {
                                      const clean = e.target.value.replace(/\D/g, '');
                                      field.onChange(clean ? Number(clean) : 0);
                                    }}
                                />
                            )}
                        />
                    </Box>
                  </Grid>
              )}
            </Grid>
          </Paper>
        )}

        {activeStep === 1 && (
          <Paper elevation={3} sx={{ p: 4, borderRadius: 2 }}>
            <Typography variant="h6" color="primary" gutterBottom>Resumen del Contrato</Typography>
            <Divider sx={{ my: 2 }} />
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Typography variant="overline" color="textSecondary">Propiedad</Typography>
                <Typography variant="body1"><strong>{selectedProperty?.street_name} {selectedProperty?.num1}</strong></Typography>
                <Typography variant="body2">{selectedProperty?.town_name}</Typography>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Typography variant="overline" color="textSecondary">Arrendatario</Typography>
                <Typography variant="body1"><strong>{selectedTenant?.name} {selectedTenant?.surname}</strong></Typography>
                <Typography variant="body2">RUT: {selectedTenant?.rut}</Typography>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Typography variant="overline" color="textSecondary">Valor Mensual</Typography>
                <Typography variant="h6" color="primary">${formData.priceClp.toLocaleString("es-CL")}</Typography>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Typography variant="overline" color="textSecondary">Duración</Typography>
                <Typography variant="body1"><strong>{formData.durationMonths} meses</strong></Typography>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Typography variant="overline" color="textSecondary">Inicia el</Typography>
                <Typography variant="body1"><strong>{new Date(formData.startDate + 'T12:00:00').toLocaleDateString("es-CL")}</strong></Typography>
              </Grid>
              {formData.isProrated && (
                <Grid size={{ xs: 12 }}>
                   <Alert severity="info">
                      El primer pago será de <strong>${formData.proratedAmount?.toLocaleString("es-CL")}</strong> (Prorrateado).
                   </Alert>
                </Grid>
              )}

              {/* Evaluación con IA */}
              <Grid size={{ xs: 12 }}>
                <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, bgcolor: 'action.hover' }}>
                  <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                    <Box display="flex" alignItems="center" gap={1}>
                      <PsychologyIcon color="primary" />
                      <Typography variant="subtitle2" fontWeight="bold">
                        Evaluación Predictiva de Riesgo IA (LightGBM)
                      </Typography>
                    </Box>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={handleEvaluateAi}
                      disabled={loadingAi}
                      startIcon={loadingAi ? <CircularProgress size={16} /> : <PsychologyIcon />}
                    >
                      {aiScore ? "Reevaluar con IA" : "Evaluar Riesgo con IA"}
                    </Button>
                  </Box>
                  {aiScore && (
                    <Box sx={{ mt: 2 }}>
                      <Alert severity={aiScore.risk_color} variant="outlined" sx={{ bgcolor: 'background.paper' }}>
                        <strong>Score: {aiScore.risk_score}/100 (Riesgo {aiScore.risk_level})</strong> — Probabilidad estimada de mora: {aiScore.delinquency_percentage}%
                        <br />
                        {aiScore.recommendation}
                      </Alert>
                    </Box>
                  )}
                </Paper>
              </Grid>
            </Grid>
          </Paper>
        )}

        <Box sx={{ mt: 4, display: 'flex', justifyContent: 'space-between' }}>
          <Button 
            key="btn-back"
            type="button" 
            disabled={activeStep === 0} 
            onClick={() => setActiveStep(prev => prev - 1)}
          >
            Atrás
          </Button>
          {activeStep < 1 ? (
            <Button 
              key="btn-next"
              type="button" 
              variant="contained" 
              onClick={handleNext}
            >
              Siguiente
            </Button>
          ) : (
            <Button 
              key="btn-confirm"
              type="button" 
              variant="contained" 
              color="success" 
              onClick={handleConfirmSubmit}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <CircularProgress size={20} color="inherit" />
                  <span>Guardando...</span>
                </Box>
              ) : "Confirmar y Activar Arriendo"}
            </Button>
          )}
        </Box>
      </Box>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert severity={snackbar.severity} variant="filled">{snackbar.message}</Alert>
      </Snackbar>

      <QuickCreateTenantDialog
        open={quickTenantModalOpen}
        onClose={() => setQuickTenantModalOpen(false)}
        onTenantCreated={handleTenantCreated}
      />
    </Box>
  );
};

export default CreateRental;
