import { useState, useRef } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { personSchema, PersonFormData } from "../../utils/schemas.ts";
import { useBanks, useBankAccountTypes } from "../../hooks/useCoreData.ts";
import { api } from "../../utils/api.ts";
import {
  AccountBalanceIcon,
  ArrowBackRoundedIcon,
  Button,
  Card,
  Divider,
  PersonIcon,
  SectionTitle,
  Snackbar,
  Stepper,
  TextField,
  buttonClasses,
} from "../../components/ui";
import BankComboBox from "../../components/BankSelect.tsx";
import BankAccountTypeComboBox from "../../components/BankAccountTypeSelect.tsx";
import { formatRUT, validateRUT } from "../../utils/RUTValidator.ts";
import { Link, useNavigate } from "react-router-dom";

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
      setTimeout(() => navigate("/dashboard/personas?tipo=propietarios"), 1000);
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

  const reviewRow = (label: string, value: React.ReactNode) => (
    <p className="text-sm text-slate-700 dark:text-slate-300">
      <span className="font-semibold text-slate-900 dark:text-white">{label}:</span> {value}
    </p>
  );

  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/dashboard/personas?tipo=propietarios" className={buttonClasses({ variant: "ghost", className: "-ml-3 mb-4" })}>
        <ArrowBackRoundedIcon />
        Volver
      </Link>

      <h1 className="mb-6 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Creación de Propietario</h1>

      <Stepper steps={steps} activeStep={activeStep} className="mb-8" />

      <form noValidate onSubmit={(e) => { e.preventDefault(); }}>
        {activeStep === 0 && (
          <div className="space-y-6">
            {/* Sección Datos Personales */}
            <Card className="p-6">
              <SectionTitle icon={<PersonIcon />} className="mb-5 text-base">Información Personal</SectionTitle>
              <div className="grid gap-4 sm:grid-cols-2">
                <Controller
                  name="rut"
                  control={control}
                  render={({ field }) => (
                    <TextField
                      {...field}
                      label="RUT"
                      placeholder="12.345.678-9"
                      error={!!errors.rut || !!rutExistsError}
                      helperText={errors.rut?.message || rutExistsError || (isCheckingRut ? "Verificando disponibilidad..." : undefined)}
                      onChange={(e) => {
                        const formatted = formatRUT(e.target.value);
                        field.onChange(formatted);
                        if (validateRUT(formatted)) checkRutExists(formatted);
                      }}
                    />
                  )}
                />
                <Controller name="name" control={control} render={({ field }) => <TextField {...field} label="Nombres" error={!!errors.name} helperText={errors.name?.message} />} />
                <Controller name="surname" control={control} render={({ field }) => <TextField {...field} label="Apellidos" error={!!errors.surname} helperText={errors.surname?.message} />} />
                <Controller name="email" control={control} render={({ field }) => <TextField {...field} type="email" label="Email" error={!!errors.email} helperText={errors.email?.message} />} />
                <Controller name="phone" control={control} render={({ field }) => <TextField {...field} type="tel" label="Teléfono" error={!!errors.phone} helperText={errors.phone?.message} />} />
              </div>
            </Card>

            {/* Sección Datos Bancarios */}
            <Card className="!bg-slate-50/80 p-6 dark:!bg-slate-900/60">
              <SectionTitle icon={<AccountBalanceIcon />} className="mb-5 text-base">Datos Bancarios para Pagos</SectionTitle>
              <div className="grid gap-4 md:grid-cols-2">
                <Controller
                  name="bankId"
                  control={control}
                  render={({ field }) => (
                    <BankComboBox
                      {...field}
                      banks={banks}
                      error={!!errors.bankId}
                      helperText={errors.bankId?.message}
                      onChange={(e) => field.onChange(e.target.value)}
                    />
                  )}
                />
                <Controller
                  name="bankAccountTypeId"
                  control={control}
                  render={({ field }) => (
                    <BankAccountTypeComboBox
                      {...field}
                      accountTypes={accountTypes}
                      error={!!errors.bankAccountTypeId}
                      helperText={errors.bankAccountTypeId?.message}
                      onChange={(e) => field.onChange(e.target.value)}
                    />
                  )}
                />
                <div className="md:col-span-2">
                  <Controller
                    name="accountNum"
                    control={control}
                    render={({ field }) => (
                      <TextField {...field} label="Número de Cuenta" error={!!errors.accountNum} helperText={errors.accountNum?.message} />
                    )}
                  />
                </div>
              </div>
            </Card>
          </div>
        )}

        {activeStep === 1 && (
          <Card className="p-6 shadow-lg sm:p-8">
            <h2 className="text-center text-lg font-bold text-blue-700 dark:text-blue-400">
              ¿Son correctos estos datos?
            </h2>
            <p className="mt-1 text-center text-sm text-slate-500 dark:text-slate-400">
              Por favor revisa la información antes de guardar el propietario.
            </p>
            <Divider className="my-5" />
            <div className="grid gap-6 sm:grid-cols-2">
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">Información Personal</p>
                <p className="font-bold text-slate-900 dark:text-white">{formData.name} {formData.surname}</p>
                {reviewRow("RUT", formData.rut)}
                {reviewRow("Email", formData.email)}
                {reviewRow("Teléfono", formData.phone)}
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">Datos Bancarios</p>
                {reviewRow("Banco", banks.find((b: any) => String(b.id) === String(formData.bankId))?.name || "No seleccionado")}
                {reviewRow("Tipo de Cuenta", accountTypes.find((t: any) => String(t.id) === String(formData.bankAccountTypeId))?.name || "No seleccionado")}
                {reviewRow("N° Cuenta", formData.accountNum)}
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
              {isSubmitting ? "Guardando..." : "Confirmar y Guardar"}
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
    </div>
  );
};

export default CreateLandlord;
