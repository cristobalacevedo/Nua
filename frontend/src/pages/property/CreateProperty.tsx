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

const steps = ["Asignar Propietario", "Dirección y Tipo", "Características", "Revisión y Confirmación"];

const CreateProperty: React.FC = () => {
  const navigate = useNavigate();
  const [activeStep, setActiveStep] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [ufValue, setUfValue] = useState<number | null>(null);
  const [isUfPrimary, setIsUfPrimary] = useState(false);
  const [ufInputVal, setUfInputVal] = useState("");

  const formatUF = (val: number | string | undefined | null) => {
    if (!val || val === "0" || val === 0) return "";
    const str = String(val);
    const parts = str.split('.');
    const integerPart = parts[0].replace(/\D/g, '');
    const formattedInt = integerPart ? Number(integerPart).toLocaleString('es-CL') : '0';
    if (parts.length > 1) {
      return `${formattedInt},${parts[1].substring(0, 2)}`;
    }
    return formattedInt;
  };
  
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
    const clean = valStr.replace(/\D/g, '');
    const num = clean ? Number(clean) : 0;
    onChange(num);
    handlePriceChange(num, "clp");
  };

  const handleUfChange = (valStr: string, onChange: (val: number) => void) => {
    let clean = valStr;
    if (clean.endsWith('.') && !clean.includes(',')) {
      clean = clean.slice(0, -1) + ',';
    }
    const parts = clean.split(',');
    const integerPart = parts[0].replace(/\D/g, '');
    const formattedInt = integerPart ? Number(integerPart).toLocaleString('es-CL') : '';
    
    let displayVal = formattedInt;
    if (parts.length > 1) {
      displayVal += ',' + parts[1].replace(/\D/g, '').substring(0, 2);
    }
    setUfInputVal(displayVal);
    
    const parsedNum = displayVal.replace(/\./g, '').replace(/,/g, '.');
    const num = parsedNum ? Number(parsedNum) : 0;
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

  const handleNext = async () => {
    let fields: (keyof PropertyFormData)[] = [];
    if (activeStep === 0) fields = ["landlordId"];
    else if (activeStep === 1) fields = ["propertyTypeId", "price", "size", "regionId", "townId", "streetName", "num1"];
    
    const isValid = await trigger(fields);
    if (isValid) setActiveStep(prev => prev + 1);
  };

  const onSubmit = async (data: any) => {
    if (isSubmitTriggered.current) return;
    isSubmitTriggered.current = true;
    setIsSubmitting(true);
    try {
      let endpoint = "api/properties/";
      if (data.propertyTypeId === 1) endpoint = "api/houses/";
      else if (data.propertyTypeId === 2) endpoint = "api/flats/";

      const payload: any = {
        street_name: data.streetName,
        num1: data.num1,
        num2: data.num2,
        town: data.townId,
        landlord: data.landlordId,
        property_type: data.propertyTypeId,
        size: data.size,
        available: 1,
        price_clp: data.price,
        price_uf: data.price_uf,
        is_uf: isUfPrimary,
        rol_sii: data.rol_sii,
        description: data.description || `Propiedad en ${data.streetName}`,
        active: true,
      };

      if (data.propertyTypeId === 1 || data.propertyTypeId === 2) {
        payload.room_qty = data.roomQty;
        payload.bath_qty = data.bathQty;
        if (data.propertyTypeId === 1) payload.floor_qty = data.floorQty;
        else payload.floor = data.floor;

        Object.entries(data.attributes).forEach(([key, value]) => {
          const snakeKey = key.replace(/[A-Z]/g, l => `_${l.toLowerCase()}`);
          payload[snakeKey] = value;
        });
      }

      await api.post(endpoint, payload);
      setSnackbar({ open: true, message: "¡Propiedad creada con éxito!", severity: "success" });
      setTimeout(() => navigate("/dashboard/propiedades/lista"), 2000);
    } catch (err) {
      setSnackbar({ open: true, message: "Error al crear la propiedad", severity: "error" });
      isSubmitTriggered.current = false; // Allow retry on failure
    } finally {
      setIsSubmitting(false);
    }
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

      <Box component="form" noValidate>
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
          />
        )}

        {activeStep === 2 && (
          <FeaturesStep control={control} formData={formData} attributes={attributes} />
        )}

        {activeStep === 3 && (
          <ReviewStep formData={formData} landlords={landlords} towns={towns} propertyTypes={propertyTypes} />
        )}

        <Box sx={{ mt: 4, display: 'flex', justifyContent: 'space-between' }}>
          <Button type="button" disabled={activeStep === 0} onClick={() => setActiveStep(prev => prev - 1)}>Atrás</Button>
          {activeStep < 3 ? (
            <Button type="button" variant="contained" onClick={handleNext}>Siguiente</Button>
          ) : (
            <Button type="button" variant="contained" color="success" onClick={handleSubmit(onSubmit)} disabled={isSubmitting}>
              {isSubmitting ? <CircularProgress size={24} /> : "Crear Propiedad"}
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
