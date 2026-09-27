import React from "react";
import { Box, Typography, Grid } from "@mui/material";

interface Props {
  formData: any;
  landlords: any[];
  towns: any[];
  propertyTypes: any[];
}

const translatePropertyType = (name?: string): string => {
  if (!name) return "";
  const map: Record<string, string> = {
    House: "Casa",
    Flat: "Departamento",
    Apartment: "Departamento",
    Office: "Oficina",
    Commercial: "Comercial",
    "Commercial Space": "Comercial",
    Storage: "Bodega",
    Warehouse: "Bodega",
    Land: "Parcela/Terreno",
    Parking: "Estacionamiento",
    Other: "Otro",
  };
  return map[name] || name;
};

const ReviewStep: React.FC<Props> = ({ formData, landlords, towns, propertyTypes }) => {
  const currentType = propertyTypes.find(t => Number(t.id) === Number(formData.propertyTypeId));
  return (
    <Box sx={{ p: 3, bgcolor: 'background.paper', borderRadius: 2 }}>
      <Typography variant="h6" color="primary" gutterBottom>Resumen de la Propiedad</Typography>
      <Grid container spacing={2}>
        <Grid size={{ sm: 6 }}>
          <Typography variant="subtitle2">Propietario</Typography>
          <Typography>{landlords.find(l => String(l.id) === String(formData.landlordId))?.full_name}</Typography>
        </Grid>
        <Grid size={{ sm: 6 }}>
          <Typography variant="subtitle2">Ubicación</Typography>
          <Typography>{formData.streetName} {formData.num1}, {towns.find(t => Number(t.id) === Number(formData.townId))?.name}</Typography>
        </Grid>
        <Grid size={{ sm: 6 }}>
          <Typography variant="subtitle2">Detalles</Typography>
          <Typography>{translatePropertyType(currentType?.name)} - ${formData.price ? Number(formData.price).toLocaleString("es-CL") : 0} CLP - {formData.size} m²</Typography>
        </Grid>
      </Grid>
    </Box>
  );
};

export default ReviewStep;
