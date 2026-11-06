import React, { useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  PersonAddRoundedIcon,
  SectionTitle,
  TextField,
} from "../../../components/ui";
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
    <Dialog open={open} onClose={handleClose} size="sm" disableDismiss={isSubmitting}>
      <DialogTitle
        showClose
        icon={<PersonAddRoundedIcon />}
        description="Ingresa los datos para registrar al arrendatario y asignarlo inmediatamente a este contrato de arriendo."
      >
        Registrar Nuevo Arrendatario
      </DialogTitle>

      <DialogContent>
        {errorMessage && (
          <Alert severity="error" className="mb-4">
            {errorMessage}
          </Alert>
        )}

        <form id="quick-tenant-form" onSubmit={handleSubmit(onSubmit)} noValidate>
          <div className="grid grid-cols-12 gap-4">
            {/* RUT */}
            <div className="col-span-12 sm:col-span-6">
              <Controller
                name="rut"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="RUT"
                    required
                    placeholder="12.345.678-9"
                    size="sm"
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
            </div>

            {/* Teléfono */}
            <div className="col-span-12 sm:col-span-6">
              <Controller
                name="phone"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="Teléfono"
                    required
                    type="tel"
                    placeholder="+56 9 1234 5678"
                    size="sm"
                    error={!!errors.phone}
                    helperText={errors.phone?.message}
                  />
                )}
              />
            </div>

            {/* Nombres */}
            <div className="col-span-12 sm:col-span-6">
              <Controller
                name="name"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="Nombres"
                    required
                    size="sm"
                    error={!!errors.name}
                    helperText={errors.name?.message}
                  />
                )}
              />
            </div>

            {/* Apellidos */}
            <div className="col-span-12 sm:col-span-6">
              <Controller
                name="surname"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="Apellidos"
                    required
                    size="sm"
                    error={!!errors.surname}
                    helperText={errors.surname?.message}
                  />
                )}
              />
            </div>

            {/* Correo Electrónico */}
            <div className="col-span-12">
              <Controller
                name="email"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="Correo Electrónico"
                    required
                    type="email"
                    placeholder="ejemplo@correo.com"
                    size="sm"
                    error={!!errors.email}
                    helperText={errors.email?.message}
                  />
                )}
              />
            </div>

            {/* Separador Datos Bancarios */}
            <div className="col-span-12 pt-1">
              <SectionTitle>Información de Cuenta Bancaria</SectionTitle>
            </div>

            {/* Banco */}
            <div className="col-span-12 sm:col-span-6">
              <Controller
                name="bankId"
                control={control}
                render={({ field }) => (
                  <BankComboBox
                    banks={banks}
                    value={field.value}
                    onChange={(e) => field.onChange(e.target.value)}
                    onBlur={field.onBlur}
                    error={!!errors.bankId}
                    helperText={errors.bankId?.message}
                  />
                )}
              />
            </div>

            {/* Tipo de Cuenta */}
            <div className="col-span-12 sm:col-span-6">
              <Controller
                name="bankAccountTypeId"
                control={control}
                render={({ field }) => (
                  <BankAccountTypeComboBox
                    accountTypes={accountTypes}
                    value={field.value}
                    onChange={(e) => field.onChange(e.target.value)}
                    onBlur={field.onBlur}
                    error={!!errors.bankAccountTypeId}
                    helperText={errors.bankAccountTypeId?.message}
                  />
                )}
              />
            </div>

            {/* Número de Cuenta */}
            <div className="col-span-12">
              <Controller
                name="accountNum"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="Número de Cuenta Bancaria"
                    required
                    size="sm"
                    error={!!errors.accountNum}
                    helperText={errors.accountNum?.message}
                  />
                )}
              />
            </div>
          </div>
        </form>
      </DialogContent>

      <DialogActions>
        <Button variant="ghost" color="neutral" onClick={handleClose} disabled={isSubmitting}>
          Cancelar
        </Button>
        <Button
          onClick={handleSubmit(onSubmit, (errs) => console.log('Quick tenant validation errors:', errs))}
          loading={isSubmitting}
          disabled={!!rutExistsError || isCheckingRut}
          startIcon={<PersonAddRoundedIcon />}
        >
          {isSubmitting ? "Registrando..." : "Guardar y Asignar"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default QuickCreateTenantDialog;
