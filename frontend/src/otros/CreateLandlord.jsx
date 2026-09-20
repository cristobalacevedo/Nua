import { useState, useEffect, useCallback} from "react";
import { api, apiStatus } from "../utils/api";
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
} from "@mui/material";
import BankComboBox from "../components/BankComboBox";
import BankAccountTypeComboBox from "../components/BankAccountTypeComboBox";
import { validateRUT, formatRUT } from "../utils/RUTValidator";

const steps = ["Datos Personales", "Datos Bancarios", "Revisión y Confirmación", "Propietario Creado"];

const validatePersonal = (fields, rutExistsError = "") => {
  const errors = {};
  if (!fields.rut) {
    errors.rut = "El RUT es obligatorio";
  } else if (!validateRUT(fields.rut)) {
    errors.rut = "El RUT no es válido";
  } else if (rutExistsError) {
    errors.rut = rutExistsError;
  }
  
  if (!fields.name) errors.name = "El nombre es obligatorio";
  if (!fields.surname) errors.surname = "El apellido es obligatorio";
  if (!fields.email) errors.email = "El email es obligatorio";
  if (!fields.phone) errors.phone = "El teléfono es obligatorio";
  return errors;
};

const validateBank = (fields) => {
  const errors = {};
  if (!fields.bankId) errors.bankId = "El banco es obligatorio";
  if (!fields.bankAccountTypeId) errors.bankAccountTypeId = "El tipo de cuenta es obligatorio";
  if (!fields.accountNum) errors.accountNum = "El número de cuenta es obligatorio";
  return errors;
};

const validateAll = (fields, rutExistsError = "") => ({ 
  ...validatePersonal(fields, rutExistsError), 
  ...validateBank(fields) 
});

export default function Landlord() {
  const [activeStep, setActiveStep] = useState(0);
  const [banks, setBanks] = useState([]); // Estado para almacenar los bancos
  const [accountTypes, setAccountTypes] = useState([]); // Estado para almacenar los tipos de cuenta
  const [isCheckingRut, setIsCheckingRut] = useState(false); // Estado para mostrar loading al verificar RUT
  const [rutExistsError, setRutExistsError] = useState(""); // Estado específico para error de RUT existente
  const [formData, setFormData] = useState({
    rut: "",
    name: "",
    surname: "",
    email: "",
    phone: "",
    type: "landlord", // Landlord by default
    bankId: "",
    bankAccountTypeId: "",
    accountNum: "",
    active: true, // Active by default
  });
  const [errors, setErrors] = useState({});

  // Snackbar state
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: "",
    severity: "success",
  });

  // Function to handle closing the snackbar
  const handleCloseSnackbar = () => {
    setSnackbar({ ...snackbar, open: false });
  };

  // Función para verificar si el RUT ya existe (con debounce)
  const checkRutExists = useCallback(async (rut) => {
    if (!rut || !validateRUT(rut)) {
      setRutExistsError("");
      return;
    }

    setIsCheckingRut(true);
    setRutExistsError("");

    try {
      const token = sessionStorage.getItem("token");
      const response = await api.get(`/api/nua/landlord/exists?rut=${encodeURIComponent(rut)}`, { // Asegura que el RUT esté codificado en la URL
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      
      if (response.data === true) {
        setRutExistsError("Ya existe un propietario con este RUT");
      } else {
        setRutExistsError("");
      }
    } catch (error) {
      console.error("Error al verificar RUT:", error);
      setRutExistsError("Error al verificar el RUT en el servidor");
    } finally {
      setIsCheckingRut(false);
    }
  }, []);

  // Efecto para manejar el debounce de la validación del RUT
  useEffect(() => {
    if (!formData.rut) { // Si el campo RUT está vacío, limpia errores y no verifica
      setRutExistsError(""); // Limpia error de RUT existente
      setIsCheckingRut(false); // Asegura que no esté en estado de verificación
      return;
    }

    // Solo hacer validación de RUT existente si el RUT tiene formato válido
    const timeoutId = setTimeout(() => {
      checkRutExists(formData.rut);
    }, 200); // 200ms de debounce

    return () => clearTimeout(timeoutId);
  }, [formData.rut, checkRutExists]);

  // Carga los bancos y los tipos de cuenta al montar el componente
  useEffect(() => {
    const token = sessionStorage.getItem("token");
    const fetchBanks = async () => {
          try {
            const res = await api.get("api/banks/", {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            });
            setBanks(res.data);
          } catch (err) {
            console.error("Error cargando bancos:", err);
          }
        };
    
        fetchBanks();
      }, []);

  useEffect(() => {
    const token = sessionStorage.getItem("token");
    const fetchAccountTypes = async () => {
          try {
            const res = await api.get("api/bank-account-types/", {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            });
            setAccountTypes(res.data);
          } catch (err) {
            console.error("Error cargando tipos de cuenta:", err);
          }
        };
    
        fetchAccountTypes();
      }, []);

  const handleChange = (e) => {
    let { name, value } = e.target;

    if (name === "rut") {
      value = formatRUT(value); // 👈 aplica formato
      // Limpiar error de RUT existente cuando el usuario modifica el campo
      if (rutExistsError) {
        setRutExistsError("");
      }
    }

    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleNext = async () => {
    let validationErrors = {};

    if (activeStep === 0) {
      // No permitir avanzar si está verificando RUT
      if (isCheckingRut) {
        setSnackbar({
          open: true,
          message: "Por favor, espere mientras se verifica el RUT",
          severity: "warning",
        });
        return;
      }

      validationErrors = validatePersonal(formData, rutExistsError);
    } else if (activeStep === 1) {
      validationErrors = validateBank(formData);
    }

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      console.log("Errores de validación:", validationErrors);
      return; // 🚨 no avanza si hay errores
    }

    setErrors({});
    setActiveStep((prev) => Math.min(prev + 1, steps.length - 1));
  };

  const handleBack = () => {
    setErrors({});
    setActiveStep((prev) => Math.max(prev - 1, 0));
  };

  // POST to backend
  const handleFinalSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    
    // Verificar si aún está validando RUT
    if (isCheckingRut) {
      setSnackbar({
        open: true,
        message: "Por favor, espere mientras se verifica el RUT",
        severity: "warning",
      });
      return;
    }

    const validationErrors = validateAll(formData, rutExistsError);
    
    if (Object.keys(validationErrors).length > 0) {
      console.log("Errores de validación:", validationErrors); 
      setErrors(validationErrors);

      const personalKeys = ["rut", "name", "surname", "email", "phone"];
      if (personalKeys.some((k) => validationErrors[k])) setActiveStep(0);
      else setActiveStep(1);
      return;
    }

    try {
      // 👇 Llamada al backend
      const token = sessionStorage.getItem("token");
      const response = await api.post(
        "api/landlords/",
        formData,
        {
          headers: {
            "Authorization": `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      // ✅ Éxito
      setSnackbar({
        open: true,
        message: "✅ Propietario creado con éxito ✅",
        severity: "success",
      });

      setFormData({
        rut: "",
        name: "",
        surname: "",
        email: "",
        phone: "",
        type: "landlord",
        bankId: "",
        bankAccountTypeId: "",
        accountNum: "",
        active: true,
      });
      setErrors({});
      setRutExistsError("");
      setActiveStep(0);

    } catch (error) {
      console.error("Error al crear propietario:", error);
      setSnackbar({
        open: true,
        message: "❌ Error al crear propietario ❌",
        severity: "error",
      });
    }
  };

  return (
    <Box label="Crear Propietario" sx={{ maxWidth: 600, mx: "auto", mt: 4, mb: 4 }}>
      <Typography variant="h6" gutterBottom>
        Creación de Propietarios
      </Typography>

      <Stepper activeStep={activeStep} alternativeLabel sx={{ mb: 4 }}>
        {steps.map((label) => (
          <Step key={label}>
            <StepLabel>{label}</StepLabel>
          </Step>
        ))}
      </Stepper>

      {/* Prevent default form submission: onSubmit evita el envío por Enter */}
      <Box component="form" onSubmit={(e) => e.preventDefault()}>
        {activeStep === 0 && (
          <Box>
            <TextField
              name="rut"
              label="RUT"
              fullWidth
              sx={{ mb: 2 }}
              value={formData.rut}
              onChange={handleChange}
              error={!!(errors.rut || rutExistsError)} // Muestra error si hay error básico o RUT existe
              helperText={rutExistsError || errors.rut} // Prioriza error de RUT existente sobre error básico
              inputProps={{ maxLength: 12 }}
              disabled={isCheckingRut}
              InputProps={{
                endAdornment: isCheckingRut && (
                  <CircularProgress size={20} sx={{ mr: 1 }} />
                ),
              }}
            />
            <TextField
              name="name"
              label="Nombre"
              fullWidth
              sx={{ mb: 2 }}
              value={formData.name}
              onChange={handleChange}
              error={!!errors.name}
              helperText={errors.name}
              inputProps={{ maxLength: 40 }}
            />
            <TextField
              name="surname"
              label="Apellido"
              fullWidth
              sx={{ mb: 2 }}
              value={formData.surname}
              onChange={handleChange}
              error={!!errors.surname}
              helperText={errors.surname}
              inputProps={{ maxLength: 40 }}
            />
            <TextField
              name="email"
              label="Email"
              type="email"
              fullWidth
              sx={{ mb: 2 }}
              value={formData.email}
              onChange={handleChange}
              error={!!errors.email}
              helperText={errors.email}
              inputProps={{ maxLength: 50 }}
            />
            <TextField
              name="phone"
              label="Teléfono"
              fullWidth
              sx={{ mb: 2 }}
              value={formData.phone}
              onChange={handleChange}
              error={!!errors.phone}
              helperText={errors.phone}
              inputProps={{ maxLength: 14 }}
            />
          </Box>
        )}

        {activeStep === 1 && (
          <Box>
            <BankComboBox 
              name="bankId"
              formData={formData} 
              setFormData={setFormData}
              error={!!errors.bankId}
              helperText={errors.bankId}
              banks={banks}
            />

            <BankAccountTypeComboBox 
              name="bankAccountTypeId"
              formData={formData}
              setFormData={setFormData}
              error={!!errors.bankAccountTypeId}
              helperText={errors.bankAccountTypeId}
            />

            <TextField
              name="accountNum"
              label="Número de Cuenta"
              fullWidth
              sx={{ mb: 2, mt: 2 }}
              value={formData.accountNum}
              onChange={handleChange}
              error={!!errors.accountNum}
              helperText={errors.accountNum}
              inputProps={{ maxLength: 25 }}
            />
          </Box>
        )}

        {activeStep === 2 && (
          <Box>
            {/* <Typography variant="h6" gutterBottom sx={{ mb: 2, mt: 2 }}>
              RESUMEN DE DATOS
            </Typography> */}

            {/* Texto centrado */}
            <Typography variant="subtitle1" gutterBottom sx={{ mt: 2, fontWeight: 'bold', textAlign: 'center' }}>
              DATOS PERSONALES:
            </Typography>
            {/* Texto en negrita */}
            <Typography sx={{ fontWeight: 'bold' }}>RUT: {formData.rut}</Typography>
            <Typography>Nombre: {formData.name}</Typography>
            <Typography>Apellido: {formData.surname}</Typography>
            <Typography>Email: {formData.email}</Typography>
            <Typography>Teléfono: {formData.phone}</Typography>

            <Typography variant="subtitle1" gutterBottom sx={{ mt: 2, fontWeight: 'bold', textAlign: 'center' }}>
              DATOS BANCARIOS:
            </Typography>
            {/* El banco debe traer el name seleccionado por el usuario, sin formData*/}
            <Typography>Banco: {banks.find((b) => b.id === formData.bankId)?.name || 'Banco no encontrado'} </Typography>
            <Typography>Tipo de Cuenta: {accountTypes.find((type) => type.id === formData.bankAccountTypeId)?.name || 'Tipo de cuenta no encontrado'}</Typography>
            <Typography>Número de Cuenta: {formData.accountNum}</Typography>
          </Box>
        )}

        <Box sx={{ mt: 4, display: "flex", justifyContent: "flex-end", position: "relative" }}>
          {activeStep > 0 && (
            <Button variant="outlined" onClick={handleBack} sx={{ mr: 2 }} type="button">
              Atrás
            </Button>
          )}

          {activeStep < steps.length - 1 ? (
            <Button 
              variant="contained" 
              onClick={handleNext} 
              type="button"
              disabled={isCheckingRut || rutExistsError}
            >
              {isCheckingRut ? "Verificando RUT..." : "Siguiente"}
            </Button>
          ) : (
            <Button variant="contained" color="success" onClick={handleFinalSubmit} type="button">
              Confirmar y Guardar
            </Button>
          )}
        </Box>
      </Box>

      {/* Snackbar global */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={handleCloseSnackbar}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert
          onClose={handleCloseSnackbar}
          severity={snackbar.severity}
          variant="filled"
          sx={{ width: "100%" }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>

    </Box>
  );
}