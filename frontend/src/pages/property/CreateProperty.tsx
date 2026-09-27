import { useState, useEffect, useRef } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { propertySchema, PropertyFormData } from "../../utils/schemas.ts";
import { useLandlords, usePropertyTypes, useRegions, useTowns } from "../../hooks/useCoreData.ts";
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
  Checkbox,
  FormControlLabel,
  Grid,
  Divider,
  InputAdornment,
  Switch,
  Stack,
} from "@mui/material";
import { Link, useNavigate } from "react-router-dom";
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import AssignLandlordStep from "./components/AssignLandlordStep";
import AddressAndTypeStep from "./components/AddressAndTypeStep";
import FeaturesStep from "./components/FeaturesStep";
import ReviewStep from "./components/ReviewStep";
import { formatCLP, formatUF, parseCLP, parseUF } from "../../utils/formatters.ts";

const steps = ["Asignar Propietario", "Dirección y Tipo", "Características", "Revisión y Confirmación"];

const CreateProperty: React.FC = () => {
  const navigate = useNavigate();
  const [activeStep, setActiveStep] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [ufValue, setUfValue] = useState<number | null>(null);
  const [isUfPrimary, setIsUfPrimary] = useState(false);
  const [ufInputVal, setUfInputVal] = useState("");
  
  // Synchronous submit flag to prevent rapid double-clicks
  const isSubmitTriggered = useRef(false);

  const { data: landlords = [], isLoading: loadingLandlords } = useLandlords();
  const { data: propertyTypes = [], isLoading: loadingTypes } = usePropertyTypes();
  const { data: regions = [], isLoading: loadingRegions } = useRegions();

  const { control, handleSubmit, watch, setValue, trigger, formState: { errors } } = useForm<PropertyFormData>({
    resolver: zodResolver(propertySchema),
    defaultValues: {
      landlordId: "",
      propertyTypeId: 0,
      price: 0,
      price_uf: 0,
      size: 0,
      roomQty: 0,
      bathQty: 0,
      floorQty: 1,
      floor: 1,
      regionId: "",
      townId: 0,
      streetName: "",
      num1: "",
      num2: "",
      description: "",
      attributes: {},
      rol_sii: "",
    }
  });

  const formData = watch();
  const { data: towns = [], isLoading: loadingTowns } = useTowns(formData.regionId);

  const priceUfVal = watch("price_uf");

  useEffect(() => {
    if (priceUfVal !== undefined && priceUfVal !== null) {
      const parsedInput = ufInputVal.replace(/\./g, '').replace(/,/g, '.');
      if (Number(parsedInput) !== Number(priceUfVal)) {
        setUfInputVal(formatUF(priceUfVal));
      }
    }
  }, [priceUfVal]);

  useEffect(() => {
    fetchUF();
  }, []);

  const fetchUF = async () => {
    try {
      const res = await fetch("https://mindicador.cl/api/uf");
      const data = await res.json();
      if (data && data.serie && data.serie[0]) {
        setUfValue(data.serie[0].valor);
      }
    } catch (err) {
      console.error("Error fetching UF:", err);
    }
  };

  const handlePriceChange = (val: number, type: "clp" | "uf") => {
    if (!ufValue) {
        setValue(type === "clp" ? "price" : "price_uf" as any, val);
        return;
    }

    if (type === "clp") {
        const calculatedUf = Number((val / ufValue).toFixed(2));
        setValue("price", val);
        setValue("price_uf" as any, calculatedUf);
    } else {
        const calculatedClp = Math.round(val * ufValue);
        setValue("price_uf" as any, val);
        setValue("price", calculatedClp);
    }
  };

  const handleClpChange = (valStr: string, onChange: (val: number) => void) => {
    const num = parseCLP(valStr);
    onChange(num);
    handlePriceChange(num, "clp");
  };

  const handleUfChange = (valStr: string, onChange: (val: number) => void) => {
    const { displayVal, num } = parseUF(valStr);
    setUfInputVal(displayVal);
    onChange(num);
    handlePriceChange(num, "uf");
  };

  const [snackbar, setSnackbar] = useState({
    open: false,
    message: "",
    severity: "success" as "success" | "error" | "warning" | "info",
  });

  const getAttributesForType = (typeId: number) => {
    if (typeId === 1) return [ // House
      { name: 'hasBalcony', label: 'Tiene Balcón', type: 'boolean' },
      { name: 'hasParking', label: 'Tiene Estacionamiento', type: 'boolean' },
      { name: 'hasStorage', label: 'Tiene Bodega', type: 'boolean' },
      { name: 'hasGarden', label: 'Tiene Jardín', type: 'boolean' },
      { name: 'hasPatio', label: 'Tiene Patio', type: 'boolean' },
      { name: 'hasPool', label: 'Tiene Piscina', type: 'boolean' },
      { name: 'hasLaundry', label: 'Tiene Lavandería', type: 'boolean' },
      { name: 'hasBBQ', label: 'Tiene Quincho/BBQ', type: 'boolean' },
    ];
    if (typeId === 2) return [ // Flat
      { name: 'hasBalcony', label: 'Tiene Balcón', type: 'boolean' },
      { name: 'parkingQty', label: 'Estacionamientos', type: 'number' },
      { name: 'storageQty', label: 'Bodegas', type: 'number' },
      { name: 'buildingHasLift', label: 'Edificio tiene Ascensor', type: 'boolean' },
      { name: 'buildingHasPool', label: 'Edificio tiene Piscina', type: 'boolean' },
      { name: 'buildingHasGym', label: 'Edificio tiene Gimnasio', type: 'boolean' },
      { name: 'buildingHasLaundry', label: 'Edificio tiene Lavandería', type: 'boolean' },
      { name: 'buildingHasBBQ', label: 'Edificio tiene Quincho/BBQ', type: 'boolean' },
    ];
    return [];
  };

  useEffect(() => {
    if (formData.propertyTypeId) {
      const attrs = getAttributesForType(formData.propertyTypeId);
      const initialAttrs: any = {};
      attrs.forEach(a => initialAttrs[a.name] = a.type === 'number' ? 0 : false);
      setValue('attributes', initialAttrs);
    }
  }, [formData.propertyTypeId, setValue]);

  const handleNext = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    let fields: (keyof PropertyFormData)[] = [];
    if (activeStep === 0) fields = ["landlordId"];
    else if (activeStep === 1) fields = ["propertyTypeId", "price", "size", "regionId", "townId", "streetName", "num1"];
    
    const isValid = await trigger(fields);
    if (!isValid) {
      setSnackbar({
        open: true,
        message: "Por favor complete todos los campos requeridos correctamente.",
        severity: "warning",
      });
      return;
    }
    setActiveStep(prev => prev + 1);
  };

  const onSubmit = async (data: any) => {
    if (isSubmitTriggered.current) return;
    isSubmitTriggered.current = true;
    setIsSubmitting(true);
    try {
      const endpoint = "api/properties/";

      const payload: any = {
        street_name: data.streetName,
        num1: data.num1,
        num2: data.num2,
        town: Number(data.townId),
        landlord: Number(data.landlordId),
        property_type: Number(data.propertyTypeId),
        size: Number(data.size),
        available: true,
        price_clp: Number(data.price),
        price_uf: data.price_uf ? Number(data.price_uf) : 0,
        is_uf: Boolean(isUfPrimary),
        rol_sii: data.rol_sii || null,
        description: data.description || `Propiedad en ${data.streetName}`,
        active: true,
      };

      if (data.propertyTypeId === 1 || data.propertyTypeId === 2) {
        payload.room_qty = Number(data.roomQty) || 0;
        payload.bath_qty = Number(data.bathQty) || 0;
        if (data.propertyTypeId === 1) payload.floor_qty = Number(data.floorQty) || 1;
        else payload.floor = Number(data.floor) || 1;

        if (data.attributes) {
          Object.entries(data.attributes).forEach(([key, value]) => {
            const snakeKey = key.replace(/[A-Z]/g, l => `_${l.toLowerCase()}`);
            payload[snakeKey] = value;
          });
        }
      }

      console.log("Submitting property payload to", endpoint, payload);
      const res = await api.post(endpoint, payload);
      console.log("Property created successfully:", res.data);
      setSnackbar({ open: true, message: "¡Propiedad creada con éxito!", severity: "success" });
      setTimeout(() => navigate("/dashboard/propiedades/lista"), 1000);
    } catch (err: any) {
      console.error("❌ Error al crear propiedad:", err);
      isSubmitTriggered.current = false; // Allow retry on failure
      setIsSubmitting(false);
      const errorMsg = 
        err.response?.data?.detail || 
        err.response?.data?.message || 
        (typeof err.response?.data === 'object' ? Object.entries(err.response.data).map(([k, v]) => `${k}: ${v}`).join(', ') : null) ||
        "Error al crear la propiedad";
      setSnackbar({ open: true, message: errorMsg, severity: "error" });
    }
  };

  const handleConfirmSubmit = (e: React.MouseEvent) => {
    e.preventDefault();
    if (isSubmitting || isSubmitTriggered.current) return;
    handleSubmit(
      onSubmit,
      (formErrors) => {
        console.error("❌ Errores de validación al crear propiedad:", formErrors);
        isSubmitTriggered.current = false;
        setIsSubmitting(false);
        const firstErrorKey = Object.keys(formErrors)[0];
        const firstErrorMessage = formErrors[firstErrorKey as keyof typeof formErrors]?.message || "Verifica los datos del formulario";
        setSnackbar({
          open: true,
          message: `Error de validación: ${firstErrorMessage}`,
          severity: "error",
        });
      }
    )(e);
  };

  const currentType = propertyTypes.find((t: any) => Number(t.id) === Number(formData.propertyTypeId));
  const attributes = getAttributesForType(formData.propertyTypeId);

  return (
    <Box sx={{ maxWidth: 1000, mx: "auto" }}>
      <Button component={Link} to="/dashboard/propiedades/lista" startIcon={<ArrowBackRoundedIcon />} sx={{ mb: 3 }}>
        Volver
      </Button>

      <Typography variant="h4" gutterBottom fontWeight="bold">Creación de Propiedad</Typography>

      <Stepper activeStep={activeStep} alternativeLabel sx={{ mb: 4 }}>
        {steps.map((label) => <Step key={label}><StepLabel>{label}</StepLabel></Step>)}
      </Stepper>

      <Box component="form" noValidate onSubmit={(e) => { e.preventDefault(); }}>
        {activeStep === 0 && (
          <AssignLandlordStep control={control} errors={errors} landlords={landlords} />
        )}

        {activeStep === 1 && (
          <AddressAndTypeStep
            control={control}
            errors={errors}
            propertyTypes={propertyTypes}
            towns={towns}
            isUfPrimary={isUfPrimary}
            setIsUfPrimary={setIsUfPrimary}
            ufValue={ufValue}
            handlePriceChange={handlePriceChange}
            formData={formData}
            setValue={setValue}
            ufInputVal={ufInputVal}
            handleClpChange={handleClpChange}
            handleUfChange={handleUfChange}
          />
        )}

        {activeStep === 2 && (
          <FeaturesStep control={control} formData={formData} attributes={attributes} />
        )}

        {activeStep === 3 && (
          <ReviewStep formData={formData} landlords={landlords} towns={towns} propertyTypes={propertyTypes} />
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
          {activeStep < 3 ? (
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
              ) : "Crear Propiedad"}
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

export default CreateProperty;
