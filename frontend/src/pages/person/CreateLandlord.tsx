import { useState, useRef } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { personSchema, PersonFormData } from "../../utils/schemas.ts";
import { useBanks, useBankAccountTypes } from "../../hooks/useCoreData.ts";
import { api } from "../../utils/api.ts";
import {
  Alert,
  Box,
  Typography,
  TextField,
  Button,
  Snackbar,
  Step,
  Stepper,
  StepLabel,
  CircularProgress,
  Grid,
  Divider,
  Paper,
  Chip,
} from "@mui/material";
import BankComboBox from "../../components/BankSelect.tsx";
import BankAccountTypeComboBox from "../../components/BankAccountTypeSelect.tsx";
import { formatRUT, validateRUT } from "../../utils/RUTValidator.ts";
import { Link, useNavigate } from "react-router-dom";
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import PersonIcon from '@mui/icons-material/Person';

const steps = ["Información del Propietario", "Revisión y Confirmación"];

const CreateLandlord: React.FC = () => {
  const navigate = useNavigate();
  const [activeStep, setActiveStep] = useState(0);
  const [isCheckingRut, setIsCheckingRut] = useState(false);
  const [rutExistsError, setRutExistsError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmitTriggered = useRef(false);

  const { data: banks = [], isLoading: loadingBanks } = useBanks();
  const { data: accountTypes = [], isLoading: loadingTypes } = useBankAccountTypes();

  const { control, handleSubmit, watch, setValue, trigger, formState: { errors } } = useForm<PersonFormData>({
    resolver: zodResolver(personSchema),
    defaultValues: {
      rut: "",
      name: "",
      surname: "",
      email: "",
      phone: "",
      bankId: "",
      bankAccountTypeId: "",
      accountNum: "",
    }
  });

  const formData = watch();

  const [snackbar, setSnackbar] = useState({
    open: false,
    message: "",
    severity: "success" as "success" | "error" | "warning" | "info",
  });

  const checkRutExists = async (rut: string) => {
    if (!rut || !validateRUT(rut)) return;
    setIsCheckingRut(true);
    try {
      const response = await api.get(`api/landlords/?rut=${encodeURIComponent(rut)}`);
      const results = response.data?.results || response.data;
      const count = typeof response.data?.count === 'number' ? response.data.count : results?.length;
      if (count > 0 || (Array.isArray(results) && results.length > 0)) {
        setRutExistsError("Ya existe un propietario con este RUT");
      } else {
        setRutExistsError("");
      }
    } catch (error) {
      console.error("Error al verificar RUT:", error);
    } finally {
      setIsCheckingRut(false);
    }
  };

  const handleNext = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (activeStep === 0) {
      const isValid = await trigger(["rut", "name", "surname", "email", "phone", "bankId", "bankAccountTypeId", "accountNum"]);
      if (!isValid) {
        setSnackbar({
          open: true,
          message: "Por favor complete todos los campos requeridos correctamente.",
          severity: "warning",
        });
        return;
      }
      if (rutExistsError) {
        setSnackbar({
          open: true,
          message: rutExistsError,
          severity: "error",
        });
        return;
      }
      setActiveStep(1);
    }
  };

  const onSubmit = async (data: any) => {
    try {
      const payload = {
        rut: data.rut,
        name: data.name,
        surname: data.surname,
        email: data.email,
        phone: data.phone,
        bank: Number(data.bankId),
        bank_account_type: Number(data.bankAccountTypeId),
        account_num: data.accountNum,
        type: "landlord",
        active: true,
      };

      await api.post("api/landlords/", payload);
      setSnackbar({
        open: true,
        message: "Propietario creado con éxito",
        severity: "success",
      });
      // Mantener isSubmitting bloqueado durante la transición para evitar envíos dobles
      setTimeout(() => navigate("/dashboard/personas/propietarios"), 1000);
    } catch (error: any) {
      isSubmitTriggered.current = false;
      setIsSubmitting(false);
      const errorMsg = 
        error.response?.data?.rut?.[0] || 
        error.response?.data?.detail || 
        error.response?.data?.message || 
        "Error al crear propietario";
      setSnackbar({
        open: true,
        message: errorMsg,
        severity: "error",
      });
    }
  };

  const handleConfirmSubmit = (e: React.MouseEvent) => {
    e.preventDefault();
    if (isSubmitting || isSubmitTriggered.current) return;
    isSubmitTriggered.current = true;
    setIsSubmitting(true);
    handleSubmit(
      onSubmit,
      () => {
        isSubmitTriggered.current = false;
        setIsSubmitting(false);
      }
    )(e);
  };

  return (
    <Box sx={{ maxWidth: 900, mx: "auto", p: 2 }}>
      <Button 
        component={Link}
        to="/dashboard/personas/propietarios"
        startIcon={<ArrowBackRoundedIcon />} 
        sx={{ mb: 3 }}
      >
        Volver
      </Button>

      <Typography variant="h4" gutterBottom fontWeight="bold">Creación de Propietario</Typography>

      <Stepper activeStep={activeStep} alternativeLabel sx={{ mb: 4 }}>
        {steps.map((label) => <Step key={label}><StepLabel>{label}</StepLabel></Step>)}
      </Stepper>

      <Box component="form" noValidate onSubmit={(e) => { e.preventDefault(); }}>
        {activeStep === 0 && (
          <Box sx={{ width: '100%' }}>
            {/* Sección Datos Personales */}
            <Box sx={{ mb: 4 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2, gap: 1 }}>
                <PersonIcon color="primary" />
                <Typography variant="h6" color="primary" fontWeight="medium">Información Personal</Typography>
              </Box>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Controller
                    name="rut"
                    control={control}
                    render={({ field }) => (
                      <TextField
                        {...field}
                        label="RUT"
                        fullWidth
                        error={!!errors.rut || !!rutExistsError}
                        helperText={errors.rut?.message || rutExistsError}
                        onChange={(e) => {
                          const formatted = formatRUT(e.target.value);
                          field.onChange(formatted);
                          if (validateRUT(formatted)) checkRutExists(formatted);
                        }}
                      />
                    )}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Controller name="name" control={control} render={({ field }) => <TextField {...field} label="Nombres" fullWidth error={!!errors.name} helperText={errors.name?.message} />} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Controller name="surname" control={control} render={({ field }) => <TextField {...field} label="Apellidos" fullWidth error={!!errors.surname} helperText={errors.surname?.message} />} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Controller name="email" control={control} render={({ field }) => <TextField {...field} label="Email" fullWidth error={!!errors.email} helperText={errors.email?.message} />} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Controller name="phone" control={control} render={({ field }) => <TextField {...field} label="Teléfono" fullWidth error={!!errors.phone} helperText={errors.phone?.message} />} />
                </Grid>
              </Grid>
            </Box>

            {/* Sección Datos Bancarios */}
            <Paper variant="outlined" sx={{ p: 3, bgcolor: '#f8f9fa', borderRadius: 2 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 3, gap: 1 }}>
                <AccountBalanceIcon color="primary" />
                <Typography variant="h6" color="primary" fontWeight="medium">Datos Bancarios para Pagos</Typography>
              </Box>
              <Grid container spacing={3}>
                <Grid size={{ xs: 12, md: 6 }}>
                  <Controller
                    name="bankId"
                    control={control}
                    render={({ field }) => (
                      <BankComboBox 
                        {...field}
                        banks={banks}
                        error={!!errors.bankId}
                        helperText={errors.bankId?.message}
                        onChange={(e: any) => field.onChange(e.target.value)}
                      />
                    )}
                  />
                </Grid>
                <Grid size={{ xs: 12, md: 6 }}>
                  <Controller
                    name="bankAccountTypeId"
                    control={control}
                    render={({ field }) => (
                      <BankAccountTypeComboBox 
                        {...field}
                        accountTypes={accountTypes}
                        error={!!errors.bankAccountTypeId}
                        helperText={errors.bankAccountTypeId?.message}
                        onChange={(e: any) => field.onChange(e.target.value)}
                      />
                    )}
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <Controller
                    name="accountNum"
                    control={control}
                    render={({ field }) => (
                      <TextField {...field} label="Número de Cuenta" fullWidth error={!!errors.accountNum} helperText={errors.accountNum?.message} />
                    )}
                  />
                </Grid>
              </Grid>
            </Paper>
          </Box>
        )}

        {activeStep === 1 && (
          <Paper elevation={3} sx={{ p: 4, borderRadius: 2 }}>
            <Typography variant="h6" color="primary" gutterBottom align="center" fontWeight="bold">
              ¿Son correctos estos datos?
            </Typography>
            <Typography variant="body2" color="textSecondary" align="center" sx={{ mb: 2 }}>
              Por favor revisa la información antes de guardar el propietario.
            </Typography>
            <Divider sx={{ my: 2 }} />
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Typography variant="overline" color="textSecondary">Información Personal</Typography>
                <Typography variant="body1" fontWeight="bold">{formData.name} {formData.surname}</Typography>
                <Typography variant="body2"><strong>RUT:</strong> {formData.rut}</Typography>
                <Typography variant="body2"><strong>Email:</strong> {formData.email}</Typography>
                <Typography variant="body2"><strong>Teléfono:</strong> {formData.phone}</Typography>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Typography variant="overline" color="textSecondary">Datos Bancarios</Typography>
                <Typography variant="body1">
                  <strong>Banco:</strong> {banks.find((b: any) => String(b.id) === String(formData.bankId))?.name || "No seleccionado"}
                </Typography>
                <Typography variant="body1">
                  <strong>Tipo de Cuenta:</strong> {accountTypes.find((t: any) => String(t.id) === String(formData.bankAccountTypeId))?.name || "No seleccionado"}
                </Typography>
                <Typography variant="body1">
                  <strong>N° Cuenta:</strong> {formData.accountNum}
                </Typography>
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
              ) : "Confirmar y Guardar"}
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

export default CreateLandlord;
