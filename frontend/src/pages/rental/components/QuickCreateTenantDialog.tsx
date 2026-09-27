import React, { useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Button,
  Grid,
  Box,
  Typography,
  CircularProgress,
  Alert,
  IconButton,
  Divider,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import PersonAddRoundedIcon from "@mui/icons-material/PersonAddRounded";
import { personSchema, PersonFormData } from "../../../utils/schemas.ts";
import { formatRUT, validateRUT } from "../../../utils/RUTValidator.ts";
import BankComboBox from "../../../components/BankSelect.tsx";
import BankAccountTypeComboBox from "../../../components/BankAccountTypeSelect.tsx";
import { useBanks, useBankAccountTypes } from "../../../hooks/useCoreData.ts";
import { api } from "../../../utils/api.ts";

interface QuickCreateTenantDialogProps {
  open: boolean;
  onClose: () => void;
  onTenantCreated: (tenant: any) => void;
}

export const QuickCreateTenantDialog: React.FC<QuickCreateTenantDialogProps> = ({
  open,
  onClose,
  onTenantCreated,
}) => {
  const queryClient = useQueryClient();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isCheckingRut, setIsCheckingRut] = useState(false);
  const [rutExistsError, setRutExistsError] = useState("");

  const { data: banks = [] } = useBanks();
  const { data: accountTypes = [] } = useBankAccountTypes();

  const {
    control,
    handleSubmit,
    setValue,
    reset,
    formState: { errors },
  } = useForm<PersonFormData>({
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
    },
  });

  const checkRutExists = async (rut: string) => {
    if (!rut || !validateRUT(rut)) return;
    setIsCheckingRut(true);
    try {
      const response = await api.get(`api/tenants/?rut=${encodeURIComponent(rut)}`);
      const results = response.data?.results || response.data;
      const count = typeof response.data?.count === "number" ? response.data.count : results?.length;
      if (count > 0 || (Array.isArray(results) && results.length > 0)) {
        setRutExistsError("Ya existe un arrendatario registrado con este RUT");
      } else {
        setRutExistsError("");
      }
    } catch (err) {
      console.error("Error al verificar RUT:", err);
    } finally {
      setIsCheckingRut(false);
    }
  };

  const handleClose = () => {
    reset();
    setErrorMessage("");
    setRutExistsError("");
    onClose();
  };

  const onSubmit = async (data: PersonFormData) => {
    if (rutExistsError) return;
    setIsSubmitting(true);
    setErrorMessage("");

    try {
      const payload = {
        rut: data.rut,
        name: data.name.trim(),
        surname: data.surname.trim(),
        email: data.email.trim(),
        phone: data.phone.trim(),
        bank: Number(data.bankId),
        bank_account_type: Number(data.bankAccountTypeId),
        account_num: data.accountNum.trim(),
        type: "tenant",
        active: true,
      };

      const response = await api.post("api/tenants/", payload);
      const newTenant = response.data;

      // Invalidate queries so lists and autocompletes update immediately
      await queryClient.invalidateQueries({ queryKey: ["tenants"] });
      await queryClient.invalidateQueries({ queryKey: ["tenants-all"] });

      // Notify parent to auto-select
      onTenantCreated(newTenant);
      handleClose();
    } catch (err: any) {
      console.error("Error creando arrendatario rápido:", err);
      const msg =
        err.response?.data?.rut?.[0] ||
        err.response?.data?.email?.[0] ||
        err.response?.data?.detail ||
        err.response?.data?.message ||
        "Error al registrar el arrendatario. Verifica los campos e intenta nuevamente.";
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", pb: 1 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <PersonAddRoundedIcon color="primary" />
          <Typography variant="h6" fontWeight="bold">
            Registrar Nuevo Arrendatario
          </Typography>
        </Box>
        <IconButton onClick={handleClose} size="small" aria-label="close">
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <Typography variant="body2" color="text.secondary" sx={{ px: 3, pb: 1 }}>
        Ingresa los datos para registrar al arrendatario y asignarlo inmediatamente a este contrato de arriendo.
      </Typography>

      <Divider />

      <DialogContent sx={{ pt: 2.5 }}>
        {errorMessage && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {errorMessage}
          </Alert>
        )}

        <Box component="form" id="quick-tenant-form" onSubmit={handleSubmit(onSubmit)} noValidate>
          <Grid container spacing={2}>
            {/* RUT */}
            <Grid size={{ xs: 12, sm: 6 }}>
              <Controller
                name="rut"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="RUT *"
                    placeholder="12.345.678-9"
                    fullWidth
                    size="small"
                    error={!!errors.rut || !!rutExistsError}
                    helperText={
                      errors.rut?.message ||
                      rutExistsError ||
                      (isCheckingRut ? "Verificando disponibilidad..." : "")
                    }
                    onChange={(e) => {
                      const formatted = formatRUT(e.target.value);
                      field.onChange(formatted);
                    }}
                    onBlur={(e) => {
                      field.onBlur();
                      checkRutExists(e.target.value);
                    }}
                  />
                )}
              />
            </Grid>

            {/* Teléfono */}
            <Grid size={{ xs: 12, sm: 6 }}>
              <Controller
                name="phone"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="Teléfono *"
                    placeholder="+56 9 1234 5678"
                    fullWidth
                    size="small"
                    error={!!errors.phone}
                    helperText={errors.phone?.message}
                  />
                )}
              />
            </Grid>

            {/* Nombres */}
            <Grid size={{ xs: 12, sm: 6 }}>
              <Controller
                name="name"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="Nombres *"
                    fullWidth
                    size="small"
                    error={!!errors.name}
                    helperText={errors.name?.message}
                  />
                )}
              />
            </Grid>

            {/* Apellidos */}
            <Grid size={{ xs: 12, sm: 6 }}>
              <Controller
                name="surname"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="Apellidos *"
                    fullWidth
                    size="small"
                    error={!!errors.surname}
                    helperText={errors.surname?.message}
                  />
                )}
              />
            </Grid>

            {/* Correo Electrónico */}
            <Grid size={{ xs: 12 }}>
              <Controller
                name="email"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="Correo Electrónico *"
                    type="email"
                    placeholder="ejemplo@correo.com"
                    fullWidth
                    size="small"
                    error={!!errors.email}
                    helperText={errors.email?.message}
                  />
                )}
              />
            </Grid>

            {/* Separador Datos Bancarios */}
            <Grid size={{ xs: 12 }}>
              <Typography variant="subtitle2" color="primary" fontWeight="bold" sx={{ mt: 1 }}>
                Información de Cuenta Bancaria
              </Typography>
            </Grid>

            {/* Banco */}
            <Grid size={{ xs: 12, sm: 6 }}>
              <Controller
                name="bankId"
                control={control}
                render={({ field }) => (
                  <BankComboBox
                    banks={banks}
                    value={field.value}
                    onChange={(e: any) => field.onChange(e.target.value)}
                    error={!!errors.bankId}
                    helperText={errors.bankId?.message}
                  />
                )}
              />
            </Grid>

            {/* Tipo de Cuenta */}
            <Grid size={{ xs: 12, sm: 6 }}>
              <Controller
                name="bankAccountTypeId"
                control={control}
                render={({ field }) => (
                  <BankAccountTypeComboBox
                    accountTypes={accountTypes}
                    value={field.value}
                    onChange={(e: any) => field.onChange(e.target.value)}
                    error={!!errors.bankAccountTypeId}
                    helperText={errors.bankAccountTypeId?.message}
                  />
                )}
              />
            </Grid>

            {/* Número de Cuenta */}
            <Grid size={{ xs: 12 }}>
              <Controller
                name="accountNum"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="Número de Cuenta Bancaria *"
                    fullWidth
                    size="small"
                    error={!!errors.accountNum}
                    helperText={errors.accountNum?.message}
                  />
                )}
              />
            </Grid>
          </Grid>
        </Box>
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
        <Button onClick={handleClose} color="inherit" disabled={isSubmitting}>
          Cancelar
        </Button>
        <Button
          type="button"
          onClick={handleSubmit(onSubmit, (errs) => console.log('Quick tenant validation errors:', errs))}
          variant="contained"
          disabled={isSubmitting || !!rutExistsError || isCheckingRut}
          startIcon={isSubmitting ? <CircularProgress size={18} color="inherit" /> : <PersonAddRoundedIcon />}
        >
          {isSubmitting ? "Registrando..." : "Guardar y Asignar"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default QuickCreateTenantDialog;
