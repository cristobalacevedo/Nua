import React from "react";
import { Box, Typography, Grid, Divider, TextField, FormControlLabel, Checkbox } from "@mui/material";
import { Controller } from "react-hook-form";

interface Props {
  control: any;
  formData: any;
  attributes: any[];
}

const FeaturesStep: React.FC<Props> = ({ control, formData, attributes }) => {
  return (
    <Box>
      <Typography variant="h6" gutterBottom>Distribución</Typography>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 4 }}>
          <Controller name="roomQty" control={control} render={({ field }) => (
            <TextField 
              {...field} 
              label="Dormitorios" 
              type="number" 
              fullWidth 
              value={field.value === 0 ? "" : field.value}
              onChange={e => {
                const val = e.target.value === "" ? 0 : Number(e.target.value);
                if (val >= 0) field.onChange(val);
              }}
              inputProps={{ min: 0 }}
            />
          )} />
        </Grid>
        <Grid size={{ xs: 4 }}>
          <Controller name="bathQty" control={control} render={({ field }) => (
            <TextField 
              {...field} 
              label="Baños" 
              type="number" 
              fullWidth 
              value={field.value === 0 ? "" : field.value}
              onChange={e => {
                const val = e.target.value === "" ? 0 : Number(e.target.value);
                if (val >= 0) field.onChange(val);
              }}
              inputProps={{ min: 0 }}
            />
          )} />
        </Grid>
        <Grid size={{ xs: 4 }}>
          <Controller 
            name={formData.propertyTypeId === 1 ? "floorQty" : "floor"} 
            control={control} 
            render={({ field }) => (
              <TextField 
                {...field} 
                label={formData.propertyTypeId === 1 ? "Pisos" : "Piso N°"} 
                type="number" 
                fullWidth 
                value={field.value === 0 && formData.propertyTypeId === 1 ? "" : field.value}
                onChange={e => {
                  const val = e.target.value === "" ? 0 : Number(e.target.value);
                  if (formData.propertyTypeId === 1 && val < 0) return;
                  field.onChange(val);
                }}
              />
            )} 
          />
        </Grid>
      </Grid>
      
      <Divider sx={{ my: 2 }} />
      <Typography variant="h6" gutterBottom>Características Adicionales</Typography>
      <Grid container spacing={2}>
        {attributes.map((attr) => (
          <Grid size={{ sm: 6, md: 4 }} key={attr.name}>
            {attr.type === 'boolean' ? (
              <Controller
                name={`attributes.${attr.name}`}
                control={control}
                render={({ field }) => (
                  <FormControlLabel
                    control={<Checkbox checked={!!field.value} onChange={e => field.onChange(e.target.checked)} />}
                    label={attr.label}
                  />
                )}
              />
            ) : (
              <Controller
                name={`attributes.${attr.name}`}
                control={control}
                render={({ field }) => (
                  <TextField 
                    {...field} 
                    label={attr.label} 
                    type="number" 
                    fullWidth 
                    size="small" 
                    value={field.value === 0 ? "" : field.value}
                    onChange={e => {
                      const val = e.target.value === "" ? 0 : Number(e.target.value);
                      if (val >= 0) field.onChange(val);
                    }}
                    inputProps={{ min: 0 }}
                  />
                )}
              />
            )}
          </Grid>
        ))}
      </Grid>
    </Box>
  );
};

export default FeaturesStep;
