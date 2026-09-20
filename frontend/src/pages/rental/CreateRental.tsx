import { useState, useEffect, useRef } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { rentalSchema, RentalFormData } from "../../utils/schemas.ts";
import { useProperties, useTenants } from "../../hooks/useCoreData.ts";
import { api } from "../../utils/api.ts";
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

const steps = ["Configuración del Contrato", "Revisión y Confirmación"];

const CreateRental: React.FC = () => {
  const navigate = useNavigate();
  const [activeStep, setActiveStep] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Synchronous submit flag to prevent rapid double-clicks
  const isSubmitTriggered = useRef(false);

  const { data: properties = [], isLoading: loadingProps } = useProperties();
  const { data: tenants = [], isLoading: loadingTenants } = useTenants();

  const availableProperties = properties.filter((p: any) => p.available === 1);

  const { control, handleSubmit, watch, setValue, trigger, formState: { errors } } = useForm<RentalFormData>({
    resolver: zodResolver(rentalSchema),
    defaultValues: {
      propertyId: "",
      tenantId: "",
      priceClp: 0,
      durationMonths: 12,
      startDate: new Date().toISOString().split('T')[0],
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

  useEffect(() => {
    if (selectedProperty) {
      setValue("priceClp", selectedProperty.price_clp || 0);
    }
  }, [selectedProperty, setValue]);

  const handleNext = async () => {
    if (activeStep === 0) {
      const isValid = await trigger(["propertyId", "tenantId", "priceClp", "durationMonths", "startDate"]);
      if (isValid) setActiveStep(1);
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
      setTimeout(() => navigate("/dashboard/arriendos"), 2000);
    } catch (error) {
      setSnackbar({
        open: true,
        message: "Error al crear el arriendo",
        severity: "error",
      });
      isSubmitTriggered.current = false;
    } finally {
      setIsSubmitting(false);
    }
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

      <Box component="form" noValidate>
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
                          label="Arrendatario"
                          error={!!errors.tenantId}
                          helperText={errors.tenantId?.message}
                          fullWidth
                        />
                      )}
                      noOptionsText="No hay arrendatarios registrados"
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
                      label="Valor Mensual (CLP)"
                      error={!!errors.priceClp}
                      helperText={errors.priceClp?.message}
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
            </Grid>
          </Paper>
        )}

        <Box sx={{ mt: 4, display: 'flex', justifyContent: 'space-between' }}>
          <Button type="button" disabled={activeStep === 0} onClick={() => setActiveStep(prev => prev - 1)}>Atrás</Button>
          {activeStep < 1 ? (
            <Button type="button" variant="contained" onClick={handleNext}>Siguiente</Button>
          ) : (
            <Button 
              type="submit"
              variant="contained" 
              color="success" 
              onClick={handleSubmit(onSubmit)}
              disabled={isSubmitting}
            >
              {isSubmitting ? <CircularProgress size={24} /> : "Confirmar y Activar Arriendo"}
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
    </Box>
  );
};

export default CreateRental;
